import "server-only";
import type { TemplateKey } from "@/lib/types";
import { audit } from "../audit";
import { withSystem, type Tx } from "../db";
import { logError } from "../errors";
import type { Actor } from "../services/members";
import { dropStale, putReminders } from "../services/messages";

/** Gyms whose plan has ended keep their data but nothing is prepared for them. Same rule as gymAccess in http.ts. */
export const openGyms = (tx: Tx) => tx`gyms g left join subscriptions b on b.gym_id = g.id where g.approval = 'open' and not g.suspended and coalesce(b.status, '') not in ('suspended','cancelled')`;

const system = (tx: Tx, gymId: string, today: string): Actor => ({ tx, gymId, today, actor: "Nafaro", userId: null, role: "system" });

/** Runs work for several gyms side by side. One gym's failure is written down and doesn't stop the others. */
export async function eachGym<T>(gyms: T[], fn: (g: T) => Promise<void>, name: (g: T) => string) {
  const queue = [...gyms], failed: string[] = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let g = queue.shift(); g !== undefined; g = queue.shift())
      try { await fn(g); } catch (e) { failed.push(name(g)); logError(`[messages] gym ${name(g)}`, e); }
  }));
  return failed;
}

/**
 * Prepares each gym's reminders once its own clock passes the time it chose, for fees due in N days, today, and N days ago.
 * One query finds what is missing across all gyms, so a run with nothing to do costs almost nothing, a run that was missed is
 * made up later the same day, and running twice adds nothing. A time after 23:30 counts as 23:30, so the day can't slip by.
 */
export async function run(): Promise<Record<string, unknown>> {
  const dropped = await withSystem((tx) => dropStale(tx)).catch((e) => { logError("[messages] clearing the list", e); return "failed"; });
  const missing = await withSystem((tx) => tx`
    with ready as materialized (
      select g.id, l.today, l.today::timestamp at time zone g.timezone as day_start, g.remind_days_before as before, g.remind_on_day as on_day, g.remind_days_after as after
      from (select g.* from ${openGyms(tx)}) g cross join lateral (select (app_now() at time zone g.timezone)::date as today, (app_now() at time zone g.timezone)::time as clock) l
      where g.auto_reminders and l.clock >= least(g.remind_time, time '23:30'))
    select r.id as gym_id, r.today::text as today, m.id as member_id, k.key
    from ready r
    cross join lateral (values ('before', r.today + r.before, r.before > 0), ('today', r.today, r.on_day), ('overdue', r.today - r.after, r.after > 0)) as k(key, due, wanted)
    join members m on m.gym_id = r.id and m.due_date = k.due and m.opt_in and m.phone is not null
    join member_state s on s.member_id = m.id and s.status not in ('archived','frozen','lapsed') and s.price - m.credit > 0
    where k.wanted
      and not exists (select 1 from messages x where x.gym_id = r.id and x.dedupe_key = 'remind:' || m.id || ':' || k.key || ':' || k.due)
      -- staff already reminded them by hand today, or have it on the list
      and not exists (select 1 from messages x where x.member_id = m.id and x.template in ('before','today','overdue')
        and ((x.status = 'opened' and x.sent_at >= r.day_start) or (x.status = 'todo' and x.template = k.key and x.about_date = k.due)))`);
  const gyms = Map.groupBy(missing, (r) => r.gymId as string);
  let prepared = 0;
  const failed = await eachGym([...gyms], async ([gymId, rows]) => {
    await withSystem(async (tx) => {
      const c = system(tx, gymId, rows[0].today);
      const { added } = await putReminders(c, rows.map((r) => ({ memberId: r.memberId as string, key: r.key as TemplateKey })), true);
      if (added) await audit(c, "Prepared WhatsApp reminders", `${added} to send`, "message");
      prepared += added;
    });
  }, ([id]) => id);
  return { prepared, dropped, gyms: gyms.size, ...(failed.length ? { failed } : {}) };
}
