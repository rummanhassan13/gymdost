import "server-only";
import { fmtLongDate } from "@/lib/format";
import { normaliseRef } from "@/lib/renewal";
import type { Approval, ApprovalKind, PayMethod } from "@/lib/types";
import { audit } from "../audit";
import type { Tx } from "../db";
import { AppError, notFound } from "../errors";
import { type Actor, extend, freeze, openDoorFor24h } from "./members";
import { recordPayment } from "./payments";

export const REQUEST_WORDS: Record<ApprovalKind, string> = { freeze: "freeze the membership", extend: "extend the membership", override: "open the door for 24 hours", accept_short: "accept less than the full fee" };
const rupees = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;

/** Open requests first, then what was decided lately. A receptionist gets their own; the database decides that. */
export async function listApprovals(tx: Tx, o: { memberId?: string; openOnly?: boolean } = {}): Promise<Approval[]> {
  return (await tx`
    select a.id, a.kind, a.member_id, m.name as member_name, a.payload, a.reason, a.requested_name, a.status, a.decided_name, a.decision_note, a.created_at, a.decided_at,
      s.status as member_status, m.due_date as member_due, s.price as member_fee
    from (
      (select * from approvals where status = 'pending' order by created_at limit 300)
      union all
      (select * from approvals where status <> 'pending' and ${!o.openOnly} order by decided_at desc limit 50)
    ) a
    join members m on m.id = a.member_id join member_state s on s.member_id = m.id
    where ${o.memberId ? tx`a.member_id = ${o.memberId}` : tx`true`}
    order by (a.status = 'pending') desc, case when a.status = 'pending' then a.created_at end, a.decided_at desc`) as unknown as Approval[];
}

export interface NewRequest { memberId: string; kind: ApprovalKind; payload: Approval["payload"]; reason: string }

/** Checks the request as far as possible now, so the owner doesn't approve something that can't be done. */
export async function requestApproval(c: Actor, r: NewRequest): Promise<{ id: string }> {
  if (!c.userId) throw new AppError("bad_request", "Someone has to be signed in to ask.");
  if (r.reason.trim().length < 3) throw new AppError("reason", "Say why, so the owner or manager can decide.");
  const [m] = await c.tx`select m.name, m.archived_at, m.frozen_until, m.credit, m.due_date, s.price, s.status from members m join member_state s on s.member_id = m.id where m.id = ${r.memberId} and m.gym_id = ${c.gymId}`;
  if (!m) throw notFound("Member");
  if (m.archivedAt) throw new AppError("archived", `${m.name} has left the gym.`);
  const p = r.payload;
  let payload: Approval["payload"] = {};
  if (r.kind === "freeze" || r.kind === "extend") {
    const max = r.kind === "freeze" ? 180 : 90;
    if (!Number.isInteger(p.days) || p.days! < 1 || p.days! > max) throw new AppError("bad_days", `Choose 1 to ${max} days.`);
    if (r.kind === "freeze" && m.status === "frozen") throw new AppError("already_frozen", `${m.name} is already frozen until ${fmtLongDate(m.frozenUntil)}.`, 409);
    if (r.kind === "freeze" && m.status === "lapsed") throw new AppError("lapsed", `${m.name}'s membership has lapsed, so there is nothing to freeze.`);
    payload = { days: p.days };
  }
  if (r.kind === "accept_short") {
    if (!Number.isInteger(p.amount) || p.amount! < 1) throw new AppError("bad_amount", "Enter the amount in whole rupees.");
    if (!p.method) throw new AppError("bad_method", "Choose how they paid.");
    if (m.credit + p.amount! >= m.price) throw new AppError("not_short", `That covers the full fee of ${rupees(m.price)}. Record it as an ordinary payment.`);
    const ref = p.method === "cash" ? null : normaliseRef(p.ref);
    if (!ref && p.method !== "cash" && p.method !== "card") throw new AppError("ref_needed", "Enter the transaction ID from the receipt.");
    if (ref) {
      const [used] = await c.tx`select m.name, p.receipt_no from payments p join members m on m.id = p.member_id where p.gym_id = ${c.gymId} and p.ref_norm = ${ref} and p.status = 'confirmed'`;
      if (used) throw new AppError("duplicate_ref", `This transaction ID was already used for ${used.name}, receipt ${used.receiptNo}.`, 409);
    }
    payload = { amount: p.amount, method: p.method, ...(ref ? { ref: p.ref!.trim() } : {}) };
  }
  const [row] = await c.tx`insert into approvals ${c.tx({
    gymId: c.gymId, memberId: r.memberId, kind: r.kind, payload: c.tx.json(payload as any), reason: r.reason.trim(), requestedBy: c.userId, requestedName: c.actor,
    createdAt: (await c.tx`select app_now() as t`)[0].t,
  })} on conflict do nothing returning id`;
  if (!row) throw new AppError("already_asked", `Someone already asked to ${REQUEST_WORDS[r.kind]} for ${m.name}. Wait for the owner or manager to answer.`, 409);
  await audit(c, "Asked for approval", `${m.name} · ${describe(r.kind, payload)} · ${r.reason.trim()}`, "approval", row.id);
  return { id: row.id };
}

export function describe(kind: ApprovalKind, p: Approval["payload"]) {
  const days = `${p.days} ${p.days === 1 ? "day" : "days"}`;
  return kind === "freeze" ? `freeze for ${days}` : kind === "extend" ? `extend by ${days}` : kind === "override" ? "open the door for 24 hours" : `accept ${rupees(p.amount ?? 0)} as the full fee`;
}

/**
 * Approving does the thing itself, in the same transaction and under the approver's name.
 * If it can't be done any more, nothing is saved and the request stays open with a clear message.
 */
export async function decide(c: Actor, id: string, decision: "approve" | "reject", note = "") {
  if (!["owner", "manager"].includes(c.role)) throw new AppError("forbidden", "Only the owner or manager can answer a request.", 403);
  const [a] = await c.tx`select a.*, m.name from approvals a join members m on m.id = a.member_id where a.id = ${id} and a.gym_id = ${c.gymId} for update of a`;
  if (!a) throw notFound("Request");
  if (a.status !== "pending") throw new AppError("already_decided", `${a.decidedName ?? "Someone"} already ${a.status} this request.`, 409, { status: a.status });
  const kind = a.kind as ApprovalKind, p = a.payload as Approval["payload"];
  await c.tx`update approvals set status = ${decision === "approve" ? "approved" : "rejected"}, decided_by = ${c.userId}, decided_name = ${c.actor}, decided_at = app_now(), decision_note = ${note.trim()} where id = ${id}`;
  if (decision === "reject") {
    await audit(c, "Said no to a request", `${a.name} · ${describe(kind, p)} · asked by ${a.requestedName}${note.trim() ? ` · ${note.trim()}` : ""}`, "approval", id);
    return { status: "rejected" as const };
  }
  const why = `${a.reason} (asked by ${a.requestedName})`;
  if (kind === "freeze") await freeze(c, a.memberId, p.days!, why);
  else if (kind === "extend") await extend(c, a.memberId, p.days!, why);
  else if (kind === "override") await openDoorFor24h(c, a.memberId, why);
  else {
    // The desk may have recorded the same money as a part payment while this was waiting.
    const [twice] = await c.tx`select receipt_no from payments where gym_id = ${c.gymId} and member_id = ${a.memberId} and status = 'confirmed' and amount = ${p.amount!} and method = ${p.method!}
      and paid_at > ${a.createdAt}::timestamptz - interval '10 minutes' limit 1`;
    if (twice) throw new AppError("paid_twice", `The same amount was already recorded for ${a.name}, receipt ${twice.receiptNo}. Reject this request, or have the owner reverse that payment first.`, 409);
    const payment = await recordPayment(c, { memberId: a.memberId, amount: p.amount!, method: p.method as PayMethod, ref: p.ref, paidAt: a.createdAt, source: "desk", takenBy: { userId: a.requestedBy, name: a.requestedName }, acceptShort: true, acceptReason: why });
    return { status: "approved" as const, payment };
  }
  return { status: "approved" as const };
}
