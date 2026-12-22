import "server-only";
import { addMonths } from "@/lib/dates";
import { computeRenewal, normaliseRef } from "@/lib/renewal";
import type { PayMethod } from "@/lib/types";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import type { Actor } from "./members";
import { prepareReceipt } from "./messages";

export interface PaymentInput {
  memberId: string;
  amount: number;
  method: PayMethod;
  ref?: string | null;
  /** When the money was paid, if that isn't now. */
  paidAt?: string;
  source: "desk" | "inbox" | "import";
  /** Treat less than the fee as a full payment. Owner or manager only. */
  acceptShort?: boolean;
  acceptReason?: string;
}
export interface PaymentResult { paymentId: string; receiptNo: number; renewed: boolean; dueDate: string; short: number; creditAfter: number; messageId: string | null }

const NEEDS_REF: PayMethod[] = ["raast", "wallet", "bank"];

/** The one place money is recorded. Desk, screenshot inbox and approvals all come through here. */
export async function recordPayment(c: Actor, p: PaymentInput): Promise<PaymentResult> {
  if (!Number.isInteger(p.amount) || p.amount < 1 || p.amount > 10_000_000) throw new AppError("bad_amount", "Enter the amount in whole rupees.");
  if (p.acceptShort && !["owner", "manager", "system"].includes(c.role)) throw forbidden("Only the owner or manager can accept less than the full fee.");
  const refNorm = p.method === "cash" ? null : normaliseRef(p.ref);
  if (NEEDS_REF.includes(p.method) && !refNorm) throw new AppError("ref_needed", "Enter the transaction ID from the receipt. It stops the same transfer being used twice.");

  const [m] = await c.tx`
    select m.*, coalesce(m.custom_price, pl.price) as price, pl.months, pl.name as plan_name from members m join plans pl on pl.id = m.plan_id
    where m.id = ${p.memberId} and m.gym_id = ${c.gymId} for update of m`;
  if (!m) throw notFound("Member");
  if (m.archivedAt) throw new AppError("archived", `${m.name} has left the gym. Bring them back before taking a payment.`);
  if (refNorm) {
    const [used] = await c.tx`select p.receipt_no, p.paid_at, m.name from payments p join members m on m.id = p.member_id where p.gym_id = ${c.gymId} and p.ref_norm = ${refNorm} and p.status = 'confirmed'`;
    if (used) throw new AppError("duplicate_ref", `This transaction ID was already used for ${used.name}, receipt ${used.receiptNo}.`, 409, { member: used.name, receiptNo: used.receiptNo, paidAt: used.paidAt });
  }
  const [{ status }] = await c.tx`select status from member_state where member_id = ${m.id}`;
  const r = computeRenewal({
    amount: p.amount, price: m.price, months: m.months, credit: m.credit, dueDate: m.dueDate, anchorDay: m.anchorDay,
    lapsed: status === "lapsed", today: c.today, acceptShort: p.acceptShort,
  });
  const [{ no }] = await c.tx`select next_number(${c.gymId}, 'receipt') as no`;
  const paid = await c.tx`insert into payments ${c.tx({
    gymId: c.gymId, receiptNo: no, memberId: m.id, planName: m.planName, price: m.price, amount: p.amount, discount: r.discount, method: p.method,
    ref: refNorm ? p.ref!.trim() : null, refNorm, recordedBy: c.userId, recordedName: c.actor, source: p.source, cycles: r.cycles,
    prevDue: m.dueDate, prevAnchor: m.anchorDay, periodFrom: r.periodFrom, periodTo: r.periodTo, creditBefore: m.credit, creditAfter: r.creditAfter,
    paidAt: p.paidAt ?? (await c.tx`select app_now() as t`)[0].t,
  })} returning id`.catch((e) => {
    // Two people recording the same transfer at the same moment
    if (e.code === "23505" && String(e.constraint_name).includes("payments_ref")) throw new AppError("duplicate_ref", "This transaction ID was just used for another payment.", 409);
    throw e;
  });
  await c.tx`select set_config('app.via', 'payment', true)`;
  await c.tx`update members set due_date = ${r.periodTo}, anchor_day = ${r.anchorDay}, credit = ${r.creditAfter} where id = ${m.id}`;
  await c.tx`select set_config('app.via', '', true)`;

  await audit(c, p.source === "inbox" ? "Confirmed screenshot payment" : p.method === "cash" ? "Recorded cash payment" : "Recorded payment",
    `${m.name} · PKR ${p.amount.toLocaleString("en-PK")}${refNorm ? ` · ${p.ref!.trim()}` : ""} · receipt ${no}${r.discount ? ` · accepted PKR ${r.discount.toLocaleString("en-PK")} short${p.acceptReason ? `: ${p.acceptReason}` : ""}` : r.short ? ` · PKR ${r.short.toLocaleString("en-PK")} still due` : ""}`,
    "payment", paid[0].id);
  const messageId = p.source === "import" ? null : await prepareReceipt(c, { memberId: m.id, amount: p.amount, until: r.periodTo, short: r.short, receiptNo: no, paymentId: paid[0].id });
  return { paymentId: paid[0].id, receiptNo: no, renewed: r.cycles > 0, dueDate: r.periodTo, short: r.short, creditAfter: r.creditAfter, messageId };
}

/** Owner only. The payment stays in the ledger, marked reversed, and the membership goes back to where it was. */
export async function reversePayment(c: Actor, paymentId: string, reason: string) {
  if (c.role !== "owner") throw forbidden("Only the owner can reverse a payment.");
  if (reason.trim().length < 3) throw new AppError("reason", "Give a reason for the reversal.");
  const [p] = await c.tx`select p.*, m.name from payments p join members m on m.id = p.member_id where p.id = ${paymentId} and p.gym_id = ${c.gymId}`;
  if (!p) throw notFound("Payment");
  const [m] = await c.tx`select m.*, pl.months from members m join plans pl on pl.id = m.plan_id where m.id = ${p.memberId} for update of m`;
  const done = await c.tx`update payments set status = 'reversed', reverse_reason = ${reason.trim()}, reversed_by = ${c.userId}, reversed_name = ${c.actor}, reversed_at = app_now()
    where id = ${paymentId} and status = 'confirmed' returning id`;
  if (!done.length) throw new AppError("already_reversed", "This payment was already reversed.", 409);

  let due = m.dueDate, anchor = m.anchorDay;
  if (p.cycles > 0) {
    if (m.dueDate === p.periodTo) { due = p.prevDue; anchor = p.prevAnchor; }
    else {
      // Something happened since (another payment, a freeze): take off exactly the months this payment bought.
      const months = (Number(p.periodTo.slice(0, 4)) - Number(p.periodFrom.slice(0, 4))) * 12 + Number(p.periodTo.slice(5, 7)) - Number(p.periodFrom.slice(5, 7));
      due = addMonths(m.dueDate, -months, m.anchorDay);
    }
  }
  const credit = m.credit - (p.creditAfter - p.creditBefore);
  await c.tx`update members set due_date = ${due}, anchor_day = ${anchor}, credit = ${credit} where id = ${m.id}`;
  await audit(c, "Reversed a payment", `${p.name} · PKR ${p.amount.toLocaleString("en-PK")} · receipt ${p.receiptNo} · ${reason.trim()}`, "payment", paymentId);
  return { memberId: m.id as string, dueDate: due };
}
