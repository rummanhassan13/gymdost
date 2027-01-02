import "server-only";
import { todayIn } from "@/lib/dates";
import type { Me } from "@/lib/types";
import type { Session } from "./auth";
import { now } from "./clock";
import { withGym, withSystem } from "./db";
import { gymAccess } from "./http";
import { countWaiting } from "./services/messages";

export async function loadMe(s: Session): Promise<Me> {
  const all = await withSystem(async (tx) => {
    // One line for each person and day, for "how much is it used" in the admin area. Nafaro's own team isn't counted.
    if (s.gymId && !s.isPlatformAdmin) await tx`insert into use_days (gym_id, user_id, day) select g.id, f.user_id, (app_now() at time zone g.timezone)::date from staff f join gyms g on g.id = f.gym_id
      where f.user_id = ${s.userId} and f.gym_id = ${s.gymId} and f.active and g.approval = 'open' on conflict do nothing`;
    return tx`select g.id, g.name, s.role, g.approval from staff s join gyms g on g.id = s.gym_id where s.user_id = ${s.userId} and s.active order by g.name`;
  });
  const gyms = all.filter((g) => g.approval === "open").map(({ id, name, role }) => ({ id, name, role }));
  const shut = gyms.length ? undefined : all[0];
  const me: Me = {
    user: { id: s.userId, name: s.name, email: s.email, phone: s.phone, totpEnabled: s.totpEnabled, isPlatformAdmin: s.isPlatformAdmin },
    gym: null, role: null, staffId: null, today: todayIn("Asia/Karachi", now()), gyms: gyms as Me["gyms"], waiting: shut ? { gym: shut.name, state: shut.approval } : null, subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0,
  };
  const a = await gymAccess(s).catch(() => null);
  if (!a) return me;
  return withGym({ userId: s.userId, gymId: a.gymId }, async (tx) => {
    const [g] = await tx`select id, slug, name, area, city, timezone, owner_phone, raast_id, account_title, default_lang, grace_days, remind_days_before, remind_on_day,
      remind_days_after, remind_time, auto_reminders, wa_mode, daily_summary, daily_summary_time from gyms`;
    const [sub] = await tx`select plan, status, trial_ends_at from subscriptions`;
    const [n] = await tx`select (select count(*)::int from inbox_items where status = 'pending') as inbox,
      (select count(*)::int from approvals where status = 'pending') as approvals`;
    const todo = await countWaiting(tx, a.gymId);
    return { ...me, gym: { ...g } as Me["gym"], role: a.role, staffId: a.staffId, today: todayIn(a.timezone, now()), subscription: sub ? ({ ...sub } as Me["subscription"]) : null, locked: a.locked, pendingInbox: n.inbox, pendingApprovals: n.approvals, toSend: todo.messages + todo.summary };
  });
}
