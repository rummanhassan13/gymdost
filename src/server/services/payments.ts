import "server-only";
import { computeRenewal, MAX_MONTHS, normaliseRef, replayWithout, type PastPayment } from "@/lib/renewal";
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
  /** Sent again when a request is retried, so the same payment is recorded once. */
  idempotencyKey?: string;
  /** Who took the money, when someone else approves it (for the cash count). */
  takenBy?: { userId: string; name: string };
}
export interface PaymentResult { paymentId: string; receiptNo: number; renewed: boolean; dueDate: string; short: number; creditAfter: number; messageId: string | null; /** True when this was a retry of a payment already recorded. */ repeated?: boolean }

const NEEDS_REF: PayMethod[] = ["raast", "wallet", "bank"];

/** The one place money is recorded. Desk, screenshot inbox and approvals all come through here. */
export async function recordPayment(c: Actor, p: PaymentInput): Promise<PaymentResult> {
  if (!Number.isInteger(p.amount) || p.amount < 0 || p.amount > 10_000_000) throw new AppError("bad_amount", "Enter the amount in whole rupees.");
  if (p.acceptShort && !["owner", "manager", "system"].includes(c.role)) throw forbidden("Only the owner or manager can accept less than the full fee.");
  const refNorm = p.method === "cash" ? null : normaliseRef(p.ref);
  if (NEEDS_REF.includes(p.method) && !refNorm) throw new AppError("ref_needed", "Enter the transaction ID from the receipt. It stops the same transfer being used twice.");

  const [m] = await c.tx`
    select m.*, coalesce(m.custom_price, pl.price) as price, pl.months, pl.name as plan_name from members m join plans pl on pl.id = m.plan_id
    where m.id = ${p.memberId} and m.gym_id = ${c.gymId} for update of m`;
  if (!m) throw notFound("Member");
  // Checked with the member locked, so two copies of one request can't both get past it.
  if (p.idempotencyKey) {
    const done = await findRepeat(c, p.idempotencyKey);
    if (done) {
      if (done.memberId !== p.memberId || done.amount !== p.amount || done.method !== p.method) throw new AppError("already_recorded", `This was already recorded as PKR ${done.amount.toLocaleString("en-PK")}, receipt ${done.receiptNo}. Close this window and check the payment.`, 409);
      return done.result;
    }
  }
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
  if (p.amount === 0 && (r.cycles === 0 || r.discount > 0)) throw new AppError("bad_amount", "Enter the amount in whole rupees.");
  if (r.cycles > 1 && r.cycles * m.months > MAX_MONTHS) throw new AppError("too_much", `That would pay for ${r.cycles * m.months} months. Check the amount.`);
  // A misread receipt can carry a time that hasn't happened yet; money is never in the future.
  const [{ recordedAt, paidAt }] = await c.tx`select app_now() as recorded_at, least(${p.paidAt ?? null}::timestamptz, app_now()) as paid_at`;
  const [{ no }] = await c.tx`select next_number(${c.gymId}, 'receipt') as no`;
  const paid = await c.tx`insert into payments ${c.tx({
    gymId: c.gymId, receiptNo: no, memberId: m.id, planName: m.planName, price: m.price, amount: p.amount, discount: r.discount, method: p.method,
    ref: refNorm ? p.ref!.trim() : null, refNorm, recordedBy: p.takenBy?.userId ?? c.userId, recordedName: p.takenBy?.name ?? c.actor, idemKey: p.idempotencyKey ?? null, source: p.source, cycles: r.cycles,
    prevDue: m.dueDate, prevAnchor: m.anchorDay, periodFrom: r.periodFrom, periodTo: r.periodTo, creditBefore: m.credit, creditAfter: r.creditAfter,
    paidAt, recordedAt,
  })} returning id`.catch((e) => {
    // Two people recording the same transfer at the same moment
    if (e.code === "23505" && String(e.constraint_name).includes("payments_ref")) throw new AppError("duplicate_ref", "This transaction ID was just used for another payment.", 409);
    if (e.code === "23505" && String(e.constraint_name).includes("payments_idem")) throw new AppError("already_recorded", "This payment was already recorded. Close this window and check the member's payments.", 409);
    throw e;
  });
  await c.tx`select set_config('app.via', 'payment', true)`;
  await c.tx`update members set due_date = ${r.periodTo}, anchor_day = ${r.anchorDay}, credit = ${r.creditAfter} where id = ${m.id}`;
  await c.tx`select set_config('app.via', '', true)`;

  await audit(c, p.amount === 0 ? "Renewed with nothing to pay" : p.source === "inbox" ? "Confirmed screenshot payment" : p.method === "cash" ? "Recorded cash payment" : "Recorded payment",
    `${m.name} · PKR ${p.amount.toLocaleString("en-PK")}${refNorm ? ` · ${p.ref!.trim()}` : ""} · receipt ${no}${r.discount ? ` · accepted PKR ${r.discount.toLocaleString("en-PK")} short${p.acceptReason ? `: ${p.acceptReason}` : ""}` : r.short ? ` · PKR ${r.short.toLocaleString("en-PK")} still due` : ""}`,
    "payment", paid[0].id);
  const messageId = p.source === "import" || p.amount === 0 ? null : await prepareReceipt(c, { memberId: m.id, amount: p.amount, until: r.periodTo, short: r.short, receiptNo: no, paymentId: paid[0].id });
  return { paymentId: paid[0].id, receiptNo: no, renewed: r.cycles > 0, dueDate: r.periodTo, short: r.short, creditAfter: r.creditAfter, messageId };
}

/** Owner only. The payment stays in the ledger, marked reversed, and the membership goes back to where it was. */
export async function reversePayment(c: Actor, paymentId: string, reason: string) {
  if (c.role !== "owner") throw forbidden("Only the owner can reverse a payment.");
  if (reason.trim().length < 3) throw new AppError("reason", "Give a reason for the reversal.");
  // Lock the member first, like recordPayment does, then read the payment as it is now.
  const [m] = await c.tx`select m.* from members m where m.id = (select member_id from payments where id = ${paymentId} and gym_id = ${c.gymId}) for update of m`;
  if (!m) throw notFound("Payment");
  const [p] = await c.tx`select * from payments where id = ${paymentId}`;
  if (p.status === "reversed") throw new AppError("already_reversed", "This payment was already reversed.", 409);

  // Receipt numbers are given out one at a time with the member locked, so they are the true order.
  const history = await c.tx`select id, receipt_no, prev_due, prev_anchor, period_from, period_to, reversal from payments where member_id = ${m.id} and cycles > 0` as unknown as PastPayment[];
  const back = { ...(p.cycles > 0 ? replayWithout(history, p.id, m as any) : { dueDate: m.dueDate, anchorDay: m.anchorDay }), credit: m.credit - (p.creditAfter - p.creditBefore) };
  const [o] = await c.tx`select max(receipt_no) as after, count(*) filter (where status = 'reversed')::int + 1 as n from payments where member_id = ${m.id}`;
  await c.tx`update payments set status = 'reversed', reverse_reason = ${reason.trim()}, reversed_by = ${c.userId}, reversed_name = ${c.actor}, reversed_at = app_now(),
    reversal = ${c.tx.json({ after: o.after, n: o.n, from: m.dueDate, to: back.dueDate })} where id = ${paymentId}`;
  await c.tx`update members set due_date = ${back.dueDate}, anchor_day = ${back.anchorDay}, credit = ${back.credit} where id = ${m.id}`;
  await audit(c, "Reversed a payment", `${m.name} · PKR ${p.amount.toLocaleString("en-PK")} · receipt ${p.receiptNo} · ${reason.trim()}`, "payment", paymentId);
  return { memberId: m.id as string, dueDate: back.dueDate, credit: back.credit };
}

async function findRepeat(c: Actor, key: string) {
  const [q] = await c.tx`select p.*, (select id from messages where gym_id = p.gym_id and dedupe_key = 'receipt:' || p.id) as message_id from payments p where p.gym_id = ${c.gymId} and p.idem_key = ${key}`;
  if (!q) return null;
  const result: PaymentResult = { paymentId: q.id, receiptNo: q.receiptNo, renewed: q.cycles > 0, dueDate: q.periodTo, short: q.cycles ? 0 : q.price - q.creditAfter, creditAfter: q.creditAfter, messageId: q.messageId, repeated: true };
  return { memberId: q.memberId as string, amount: q.amount as number, method: q.method as string, receiptNo: q.receiptNo as number, result };
}
