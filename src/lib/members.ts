import { addDays, diffDays } from "./dates";
import { fmtDate, fmtLongDate } from "./format";
import { TEMPLATE_LABEL } from "./templates";
import type { Approval, Gym, Member, MessageStatus } from "./types";

/** Search by name (words in any order), phone in any common way of writing it, or number on the door device. */
export function matchesMember(m: Pick<Member, "name" | "code"> & { phone?: string | null }, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const name = m.name.toLowerCase();
  if (q.split(/\s+/).every((w) => name.includes(w))) return true;
  if (!/^[\d\s+()-]+$/.test(q)) return false;
  const digits = q.replace(/\D/g, "");
  if (!digits) return false;
  return String(m.code).startsWith(digits) || !!m.phone?.includes(digits.replace(/^(0092|0)/, ""));
}

/** Pays, but hardly comes any more. The same rule is counted in SQL for Today (services/reports.ts). Needs at least one visit on record, so gyms without a door device don't see everyone here. */
export const comingLess = (m: Pick<Member, "status" | "visits30" | "lastVisit" | "joinDate">, today: string) =>
  ["active", "due_soon", "due_today"].includes(m.status) && m.visits30 <= 3 && !!m.lastVisit && diffDays(today, m.joinDate) >= 14;

/** Costs less, and less for each month too. Moving someone there is a discount, so it takes the owner or manager; going from quarterly to monthly isn't. The database checks the same (0009). */
export const cheaperPlan = (to: { price: number; months: number }, from: { price: number; months: number }) => to.price < from.price && to.price * from.months < from.price * to.months;

/** What they need to pay to renew, after any part payment. */
export const feeDue = (m: Pick<Member, "price" | "credit">) => Math.max(0, m.price - m.credit);

const SENT: Record<MessageStatus, string> = {
  todo: "ready to send", opened: "opened in WhatsApp", queued: "waiting to go out", sending: "going out", sent: "sent", delivered: "delivered", read: "read", failed: "failed", skipped: "skipped", received: "received",
};
export const statusWords = (s: MessageStatus) => SENT[s];
export const messageText = (m: { template: keyof typeof TEMPLATE_LABEL | null; status: MessageStatus }) => `${m.template ? TEMPLATE_LABEL[m.template] : "Message"} · ${SENT[m.status]}`;

/** Who gets an automatic reminder on a given day. */
export const remindedOn = (m: Member, day: string, g: Pick<Gym, "remindDaysBefore" | "remindOnDay" | "remindDaysAfter">) => {
  if (!m.optIn || !m.phone || feeDue(m) === 0 || m.status === "archived" || (m.frozenUntil && m.frozenUntil >= day)) return false;
  const d = diffDays(m.dueDate, day);
  return (g.remindDaysBefore > 0 && d === g.remindDaysBefore) || (g.remindOnDay && d === 0) || (g.remindDaysAfter > 0 && d === -g.remindDaysAfter);
};

export const nDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
export const everyMonths = (n: number) => (n === 1 ? "month" : `${n} months`);

/** What a request asks for, e.g. "Freeze for 7 days". */
export function requestTitle(a: Pick<Approval, "kind" | "payload">) {
  if (a.kind === "freeze") return `Freeze for ${nDays(a.payload.days ?? 0)}`;
  if (a.kind === "extend") return `Add ${nDays(a.payload.days ?? 0)}`;
  if (a.kind === "override") return "Let in for 24 hours";
  return `Accept PKR ${(a.payload.amount ?? 0).toLocaleString("en-PK")} as the full fee`;
}
/** What approving it will do, in words. */
export function requestEffect(a: Pick<Approval, "kind" | "payload" | "memberDue">, today: string) {
  if (a.kind === "freeze") return `The door pauses until ${fmtDate(addDays(today, (a.payload.days ?? 1) - 1))} and the fee moves to ${a.memberDue ? fmtLongDate(addDays(a.memberDue, a.payload.days ?? 0)) : "later"}.`;
  if (a.kind === "extend") return `The next fee moves from ${a.memberDue ? fmtDate(a.memberDue) : "now"} to ${a.memberDue ? fmtLongDate(addDays(a.memberDue, a.payload.days ?? 0)) : "later"}.`;
  if (a.kind === "override") return "The door opens for them for 24 hours from when you approve.";
  return "Records the payment and renews them as if they had paid in full.";
}
