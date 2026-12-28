import "server-only";
import { now } from "../clock";
import { withSystem } from "../db";
import { summaryText } from "../services/summary";
import { eachGym, openGyms } from "./reminders";

/**
 * Prepares the owner's evening summary once a day: a message with no member, addressed to the owner's number, that only the
 * owner sees. A time before 06:00 means the day that just ended. If the evening was missed, it is made up until 06:00.
 */
export async function run(): Promise<Record<string, unknown>> {
  const due = await withSystem((tx) => tx`
    select g.id, d.day::text as day from (select g.* from ${openGyms(tx)}) g
    cross join lateral (select (app_now() at time zone g.timezone)::date as today, (app_now() at time zone g.timezone)::time as clock) l
    cross join lateral (select case
      when g.daily_summary_time < time '06:00' then case when l.clock >= g.daily_summary_time then l.today - 1 end
      when l.clock >= least(g.daily_summary_time, time '23:30') then l.today
      when l.clock < time '06:00' then l.today - 1 end as day) d
    where g.daily_summary and g.owner_phone is not null and d.day is not null and (g.created_at at time zone g.timezone)::date <= d.day
      and exists (select 1 from members m where m.gym_id = g.id)
      and not exists (select 1 from messages x where x.gym_id = g.id and x.dedupe_key = 'summary:' || d.day)`);
  let prepared = 0;
  const failed = await eachGym([...due], async (g) => {
    await withSystem(async (tx) => {
      const body = await summaryText(tx, g.id, g.day);
      const added = await tx`insert into messages (gym_id, template, lang, about_date, phone, body, channel, status, dedupe_key, automatic, created_at)
        select id, 'summary', 'en', ${g.day}, owner_phone, ${body}, 'click', 'todo', ${"summary:" + g.day}, true, ${now()} from gyms where id = ${g.id} on conflict do nothing returning id`;
      if (!added.length) return;
      prepared++;
      await tx`update messages set status = 'skipped', error = 'Replaced by a newer summary' where gym_id = ${g.id} and template = 'summary' and status = 'todo' and id <> ${added[0].id}`;
    });
  }, (g) => g.id as string);
  return { prepared, ...(failed.length ? { failed } : {}) };
}
