import "server-only";
import { csvLine } from "@/lib/csv";
import { displayPhone } from "@/lib/format";
import { LANG_LABEL } from "@/lib/templates";
import { METHOD_LABEL, STATUS_LABEL, type Lang, type MemberStatus, type PayMethod } from "@/lib/types";
import { AppError } from "../errors";
import type { Scope } from "./reports";

export const EXPORTS = ["members", "payments", "checkins", "audit"] as const;
export type ExportName = (typeof EXPORTS)[number];

const phone = (p: string | null) => (p ? displayPhone(p) : "");
const APPROVED: Record<string, string> = { allowed: "Let in", blocked: "Turned away", unknown: "Not recognised" };

/**
 * One of the gym's records as CSV text, in pieces so a big gym doesn't fill the memory.
 * Dates are 2026-12-22 and times 18:05 on the gym's own clock: spreadsheets read both, whatever country they're set to.
 */
export async function exportCsv(s: Scope, what: ExportName, range: { from?: string | null; to?: string | null } = {}) {
  const { tx } = s;
  const day = (col: string) => tx`to_char(${tx(col)} at time zone ${s.timezone}, 'YYYY-MM-DD')`;
  const time = (col: string) => tx`to_char(${tx(col)} at time zone ${s.timezone}, 'HH24:MI')`;
  const inRange = (col: string) => tx`${range.from ? tx`and ${tx(col)} >= (${range.from}::date::timestamp at time zone ${s.timezone})` : tx``} ${range.to ? tx`and ${tx(col)} < ((${range.to}::date + 1)::timestamp at time zone ${s.timezone})` : tx``}`;

  let head: string[], query: any, row: (r: any) => unknown[];
  if (what === "members") {
    head = ["Number", "Name", "Phone", "Gender", "Plan", "Months", "Fee (PKR)", "Status", "Next due", "Paid ahead (PKR)", "Owes from before (PKR)", "Joined", "Frozen until", "Trainer", "WhatsApp messages", "Language", "Visits in 30 days", "Last visit", "Notes"];
    query = tx`select m.*, p.name as plan_name, p.months, st.price, st.status, t.name as trainer, v.n as visits, ${day("v.last")} as last_visit
      from members m join plans p on p.id = m.plan_id join member_state st on st.member_id = m.id left join staff t on t.id = m.trainer_id
      left join lateral (select count(*) filter (where c.at > app_now() - interval '30 days') as n, max(c.at) as last from checkins c where c.member_id = m.id and c.result = 'allowed') v on true
      where m.gym_id = ${s.gymId} order by m.code`;
    row = (r) => [r.code, r.name, phone(r.phone), r.gender === "M" ? "Male" : r.gender === "F" ? "Female" : "", r.planName, r.months, r.price, STATUS_LABEL[r.status as MemberStatus], r.dueDate, Math.max(0, r.credit), Math.max(0, -r.credit), r.joinDate,
      r.status === "frozen" ? r.frozenUntil : "", r.trainer, r.optIn ? "Yes" : "No", LANG_LABEL[r.lang as Lang], r.visits, r.lastVisit, r.notes];
  } else if (what === "payments") {
    head = ["Receipt", "Paid on", "Time", "Member number", "Member", "Phone", "Plan", "Fee (PKR)", "Amount (PKR)", "Let off (PKR)", "Method", "Transaction ID", "Covers from", "Covers to", "Fees covered", "Recorded by", "Recorded on", "From", "Status", "Reversed by", "Reversed on", "Reason"];
    query = tx`select p.*, m.name, m.code, m.phone, ${day("p.paid_at")} as day, ${time("p.paid_at")} as time, ${day("p.recorded_at")} as recorded, ${day("p.reversed_at")} as reversed
      from payments p join members m on m.id = p.member_id where p.gym_id = ${s.gymId} ${inRange("p.paid_at")} order by p.receipt_no`;
    row = (r) => [r.receiptNo, r.day, r.time, r.code, r.name, phone(r.phone), r.planName, r.price, r.amount, r.discount, METHOD_LABEL[r.method as PayMethod], r.ref, r.cycles ? r.periodFrom : "", r.cycles ? r.periodTo : "", r.cycles,
      r.recordedName, r.recorded, r.source === "inbox" ? "Screenshot" : r.source === "import" ? "Import" : "Desk", r.status === "reversed" ? "Reversed" : "Confirmed", r.reversedName, r.reversed, r.reverseReason];
  } else if (what === "checkins") {
    head = ["Date", "Time", "Member number", "Member", "How", "Result", "Reason", "Door"];
    query = tx`select c.*, m.name, coalesce(m.code::text, c.code) as number, d.name as door, ${day("c.at")} as day, ${time("c.at")} as time
      from checkins c left join members m on m.id = c.member_id left join devices d on d.id = c.device_id where c.gym_id = ${s.gymId} ${inRange("c.at")} order by c.at`;
    row = (r) => [r.day, r.time, r.number, r.name ?? "Unknown", r.method === "qr" ? "QR code" : r.method === "pin" ? "PIN" : r.method === "desk" ? "By staff" : r.method[0].toUpperCase() + r.method.slice(1), APPROVED[r.result], r.reason, r.door];
  } else {
    head = ["Date", "Time", "Who", "What", "Details"];
    query = tx`select a.*, ${day("a.at")} as day, ${time("a.at")} as time from audit a where a.gym_id = ${s.gymId} ${inRange("a.at")} order by a.id`;
    row = (r) => [r.day, r.time, r.actor, r.action, r.detail];
  }
  const parts = ["\ufeff" + csvLine(head)];
  let count = 0;
  for await (const rows of query.cursor(2000)) {
    count += rows.length;
    parts.push(rows.map((r: any) => csvLine(row(r))).join(""));
  }
  return { parts, count };
}

export function readExportName(v: string): ExportName {
  if (!(EXPORTS as readonly string[]).includes(v)) throw new AppError("not_found", "There's no export with that name.", 404);
  return v as ExportName;
}
