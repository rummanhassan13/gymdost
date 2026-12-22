import "server-only";
import { todayIn } from "@/lib/dates";
import type { Me } from "@/lib/types";
import type { Session } from "./auth";
import { now } from "./clock";
import { withGym, withSystem } from "./db";
import { gymAccess } from "./http";
import { countWaiting } from "./services/messages";

export async function loadMe(s: Session): Promise<Me> {
  const gyms = await withSystem((tx) => tx`select g.id, g.name, s.role from staff s join gyms g on g.id = s.gym_id where s.user_id = ${s.userId} and s.active order by g.name`);
  const me: Me = {
    user: { id: s.userId, name: s.name, email: s.email, phone: s.phone, totpEnabled: s.totpEnabled, isPlatformAdmin: s.isPlatformAdmin },
    gym: null, role: null, staffId: null, today: todayIn("Asia/Karachi", now()), gyms: gyms.map((g) => ({ ...g })) as Me["gyms"], subscription: null, locked: null, pendingInbox: 0, pendingApprovals: 0, toSend: 0,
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
