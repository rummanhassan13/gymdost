import "server-only";
import { addDays } from "@/lib/dates";
import { fmtDate, num, pkr } from "@/lib/format";
import { METHOD_LABEL, type PayMethod } from "@/lib/types";
import type { Tx } from "../db";

/** The owner's evening summary for one day in the gym's time zone. Worked out again when it is opened, so late payments count. */
export async function summaryText(tx: Tx, gymId: string, day: string): Promise<string> {
  const [g] = await tx`select name, (${day}::date::timestamp at time zone timezone) as start, ((${day}::date + 1)::timestamp at time zone timezone) as finish from gyms where id = ${gymId}`;
  const inDay = (col: string) => tx`${tx(col)} >= ${g.start} and ${tx(col)} < ${g.finish}`;
  const paid = await tx`select method, count(*)::int as n, sum(amount)::int as total from payments
    where gym_id = ${gymId} and status = 'confirmed' and source <> 'import' and ${inDay("paid_at")} group by method order by total desc`;
  const [late] = await tx`select count(*)::int as n, coalesce(sum(amount), 0)::int as total from payments
    where gym_id = ${gymId} and status = 'confirmed' and source <> 'import' and ${inDay("recorded_at")} and paid_at < ${g.start}`;
  const [back] = await tx`select count(*)::int as n, coalesce(sum(amount), 0)::int as total from payments where gym_id = ${gymId} and status = 'reversed' and ${inDay("reversed_at")}`;
  const [door] = await tx`select count(*) filter (where result = 'allowed')::int as allowed, count(*) filter (where result <> 'allowed')::int as turned from checkins where gym_id = ${gymId} and ${inDay("at")}`;
  const [{ n: shots }] = await tx`select count(*)::int as n from inbox_items where gym_id = ${gymId} and status = 'pending'`;
  const [due] = await tx`select count(*)::int as n, coalesce(sum(greatest(s.price - m.credit, 0)), 0)::int as total from members m join member_state s on s.member_id = m.id
    where m.gym_id = ${gymId} and m.due_date = ${addDays(day, 1)} and s.status not in ('archived','frozen')`;
  const count = paid.reduce((a, p) => a + p.n, 0), total = paid.reduce((a, p) => a + p.total, 0);
  const lines = [`${g.name}, ${fmtDate(day, { weekday: "short", day: "numeric", month: "short" })}`, ""];
  if (count) lines.push(`Collected: ${pkr(total)} from ${count} ${count === 1 ? "payment" : "payments"}`, ...paid.map((p) => `- ${METHOD_LABEL[p.method as PayMethod]}: ${pkr(p.total)}`));
  else lines.push("Collected: nothing today");
  if (late.n) lines.push(`Entered today for earlier days: ${pkr(late.total)} (${late.n})`);
  if (back.n) lines.push(`Reversed: ${pkr(back.total)} (${back.n})`);
  lines.push(`Screenshots waiting: ${num(shots)}`, `Check-ins: ${num(door.allowed)}${door.turned ? `, turned away ${num(door.turned)}` : ""}`, `Due tomorrow: ${due.n ? `${num(due.n)} ${due.n === 1 ? "member" : "members"}, ${pkr(due.total)}` : "nobody"}`);
  return lines.join("\n");
}
