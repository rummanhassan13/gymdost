import "server-only";
import { addDays, dayOf } from "@/lib/dates";
import type { Lang, Member } from "@/lib/types";
import { audit } from "../audit";
import type { Tx } from "../db";
import { AppError, notFound } from "../errors";
import type { GymCtx } from "../http";

/** What services need from a request. Jobs build one with role "system". */
export type Actor = Pick<GymCtx, "tx" | "gymId" | "actor" | "today"> & { userId: string | null; role: GymCtx["role"] | "system"; staffId?: string | null };

/** Members with their status and door access, as the screens show them. `where` narrows the list. */
export async function listMembers(tx: Tx, opts: { id?: string; includeArchived?: boolean } = {}): Promise<Member[]> {
  const rows = await tx`
    select m.id, m.code, m.name, m.phone, m.gender, m.plan_id, p.name as plan_name, p.months as plan_months, s.price, m.custom_price,
      m.trainer_id, m.join_date, m.due_date, m.anchor_day, m.credit, m.frozen_from, m.frozen_until, m.override_until, m.opt_in, m.lang, m.notes,
      s.status, s.access, s.access_reason, coalesce(v.n, 0) as visits30, v.last as last_visit, r.last_reminder, m.created_at
    from members m
    join member_state s on s.member_id = m.id
    join plans p on p.id = m.plan_id
    left join lateral (select count(*) filter (where c.at > app_now() - interval '30 days')::int as n, max(c.at) as last
      from checkins c where c.member_id = m.id and c.result = 'allowed') v on true
    left join lateral (select jsonb_build_object('template', g.template, 'status', g.status, 'at', coalesce(g.sent_at, g.created_at)) as last_reminder
      from messages g where g.member_id = m.id and g.template in ('before','today','overdue') and g.status not in ('skipped','failed')
      order by g.created_at desc limit 1) r on true
    where ${opts.id ? tx`m.id = ${opts.id}` : opts.includeArchived ? tx`true` : tx`m.archived_at is null`}
    order by m.name`;
  return rows as unknown as Member[];
}
export async function getMember(tx: Tx, id: string): Promise<Member> {
  const [m] = await listMembers(tx, { id });
  if (!m) throw notFound("Member");
  return m;
}

export interface NewMember {
  name: string; phone: string | null; gender?: "M" | "F" | null; planId: string; customPrice?: number | null; trainerId?: string | null;
  joinDate?: string; dueDate?: string; optIn: boolean; lang: Lang; notes?: string;
}
/** Adds a member. With no due date they owe their first fee today. */
export async function createMember(c: Actor, m: NewMember): Promise<string> {
  const [plan] = await c.tx`select id from plans where id = ${m.planId} and gym_id = ${c.gymId} and active`;
  if (!plan) throw new AppError("bad_plan", "Choose one of your gym's plans.");
  if (m.phone) {
    const [same] = await c.tx`select name from members where gym_id = ${c.gymId} and phone = ${m.phone} and lower(name) = lower(${m.name}) and archived_at is null`;
    if (same) throw new AppError("duplicate_member", `${same.name} is already a member with this phone number.`, 409);
  }
  if (m.customPrice != null && !["owner", "manager", "system"].includes(c.role)) throw new AppError("forbidden", "Only the owner or manager can set a special price.", 403);
  const [{ code }] = await c.tx`select next_number(${c.gymId}, 'member') as code`;
  const join = m.joinDate ?? c.today;
  const due = m.dueDate ?? c.today;
  const [r] = await c.tx`insert into members ${c.tx({
    gymId: c.gymId, code, name: m.name, phone: m.phone, gender: m.gender ?? null, planId: m.planId, customPrice: m.customPrice ?? null, trainerId: m.trainerId ?? null,
    joinDate: join, dueDate: due, anchorDay: dayOf(due), optIn: m.optIn, optInAt: m.optIn ? new Date().toISOString() : null, lang: m.lang, notes: m.notes ?? "",
  })} returning id`;
  await event(c, r.id, "joined", null, `Number ${code}`);
  await audit(c, "Added member", `${m.name} · number ${code}`, "member", r.id);
  return r.id;
}

async function event(c: Actor, memberId: string, kind: string, days: number | null, detail: string) {
  await c.tx`insert into membership_events (gym_id, member_id, kind, days, detail, actor) values (${c.gymId}, ${memberId}, ${kind}, ${days}, ${detail}, ${c.actor})`;
}
async function lock(c: Actor, id: string) {
  const [m] = await c.tx`select * from members where id = ${id} and gym_id = ${c.gymId} for update`;
  if (!m) throw notFound("Member");
  if (m.archivedAt) throw new AppError("archived", `${m.name} has left the gym. Bring them back first.`);
  return m;
}
const wholeDays = (days: number, max: number) => {
  if (!Number.isInteger(days) || days < 1 || days > max) throw new AppError("bad_days", `Choose 1 to ${max} days.`);
};

/* The next four run only for owners and managers, directly or by approving a request. The database checks this too. */

/** Freezes from today for whole days and moves the due date by the same number. */
export async function freeze(c: Actor, id: string, days: number, reason: string) {
  wholeDays(days, 180);
  const m = await lock(c, id);
  if (m.frozenUntil && m.frozenUntil >= c.today) throw new AppError("already_frozen", `${m.name} is already frozen.`);
  const due = addDays(m.dueDate, days);
  await c.tx`update members set frozen_from = ${c.today}, frozen_until = ${addDays(c.today, days - 1)}, due_date = ${due}, anchor_day = ${dayOf(due)}, override_until = null where id = ${id}`;
  await event(c, id, "freeze", days, reason);
  await audit(c, "Froze membership", `${m.name} · ${days} days · due date moved to ${due}${reason ? ` · ${reason}` : ""}`, "member", id);
}
/** Ends a freeze today and gives back the days that weren't used. */
export async function unfreeze(c: Actor, id: string) {
  const m = await lock(c, id);
  if (!m.frozenUntil || m.frozenUntil < c.today) throw new AppError("not_frozen", `${m.name} isn't frozen.`);
  const unused = Math.round((Date.parse(m.frozenUntil) - Date.parse(c.today)) / 86_400_000) + 1;
  const due = addDays(m.dueDate, -unused);
  await c.tx`update members set frozen_from = null, frozen_until = null, due_date = ${due}, anchor_day = ${dayOf(due)} where id = ${id}`;
  await event(c, id, "unfreeze", unused, "");
  await audit(c, "Ended freeze early", `${m.name} · ${unused} unused days taken back`, "member", id);
}
export async function extend(c: Actor, id: string, days: number, reason: string) {
  wholeDays(days, 90);
  if (!reason.trim()) throw new AppError("reason", "Give a reason, so the record makes sense later.");
  const m = await lock(c, id);
  const due = addDays(m.dueDate, days);
  await c.tx`update members set due_date = ${due}, anchor_day = ${dayOf(due)} where id = ${id}`;
  await event(c, id, "extend", days, reason);
  await audit(c, "Extended membership", `${m.name} · +${days} days · ${reason}`, "member", id);
}
export async function openDoorFor24h(c: Actor, id: string, reason: string) {
  const m = await lock(c, id);
  await c.tx`update members set override_until = app_now() + interval '24 hours' where id = ${id}`;
  await event(c, id, "override", 1, reason);
  await audit(c, "Opened door for 24 hours", `${m.name}${reason ? ` · ${reason}` : ""}`, "member", id);
}
