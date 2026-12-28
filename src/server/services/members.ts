import "server-only";
import { addDays, addMonths, dayOf, diffDays } from "@/lib/dates";
import { fmtLongDate } from "@/lib/format";
import { cheaperPlan } from "@/lib/members";
import { type Lang, type Member, can } from "@/lib/types";
import { audit } from "../audit";
import { now } from "../clock";
import type { Tx } from "../db";
import { AppError, notFound } from "../errors";
import type { GymCtx } from "../http";

/** What services need from a request. Jobs build one with role "system". */
export type Actor = Pick<GymCtx, "tx" | "gymId" | "actor" | "today"> & { userId: string | null; role: GymCtx["role"] | "system"; staffId?: string | null };

/** Members with their status and door access, as the screens show them. `where` narrows the list. */
export async function listMembers(tx: Tx, opts: { id?: string; includeArchived?: boolean } = {}): Promise<Member[]> {
  const since = new Date(now().getTime() - 30 * 86_400_000).toISOString(); // worked out here so the index can use it
  const rows = await tx`
    select m.id, m.code, m.name, m.phone, m.gender, m.plan_id, p.name as plan_name, p.months as plan_months, s.price, m.custom_price,
      m.trainer_id, m.join_date, m.due_date, m.anchor_day, m.credit, m.frozen_from, m.frozen_until, m.override_until, m.opt_in, m.lang, m.notes,
      s.status, s.access, s.access_reason, v.n as visits30, l.at as last_visit, r.last_reminder, m.created_at
    from members m
    join member_state s on s.member_id = m.id
    join plans p on p.id = m.plan_id
    left join lateral (select count(*)::int as n from checkins c where c.member_id = m.id and c.result = 'allowed' and c.at > ${since}) v on true
    left join lateral (select c.at from checkins c where c.member_id = m.id and c.result = 'allowed' order by c.at desc limit 1) l on true
    left join lateral (select jsonb_build_object('template', g.template, 'status', g.status, 'at', coalesce(g.sent_at, g.created_at)) as last_reminder
      from messages g where g.member_id = m.id and g.template in ('before','today','overdue') and g.status not in ('skipped','failed')
      order by g.created_at desc limit 1) r on true
    where ${opts.id ? tx`m.id = ${opts.id}` : opts.includeArchived ? tx`true` : tx`m.archived_at is null`}
    order by m.name`;
  return rows as unknown as Member[];
}

/** What a trainer may see of their own clients: no phone number, fee, due date or anything that hints at payment. */
export type TrainerMember = Pick<Member, "id" | "code" | "name" | "gender" | "planName" | "trainerId" | "joinDate" | "frozenFrom" | "frozenUntil" | "status" | "access" | "accessReason" | "visits30" | "lastVisit" | "notes" | "lang" | "createdAt">;
export function forTrainer(m: Member): TrainerMember {
  const { id, code, name, gender, planName, trainerId, joinDate, frozenFrom, frozenUntil, access, visits30, lastVisit, notes, lang, createdAt } = m;
  const status = m.status === "frozen" || m.status === "lapsed" || m.status === "archived" ? m.status : "active";
  return { id, code, name, gender, planName, trainerId, joinDate, frozenFrom, frozenUntil, status, access, accessReason: access ? null : status === "frozen" ? "Membership frozen" : "Ask the front desk", visits30, lastVisit, notes, lang, createdAt };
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
const isBoss = (c: Actor) => c.role === "system" || can(c.role, "override");
const samePerson = (c: Actor, name: string, phone: string, notId: string | null = null) => c.tx`
  select id, name, archived_at from members where gym_id = ${c.gymId} and phone = ${phone} and lower(name) = lower(${name}) and id is distinct from ${notId}
  order by archived_at nulls first limit 1`;
async function checkPlan(c: Actor, id: string) {
  const [plan] = await c.tx`select id, name, price, months from plans where id = ${id} and gym_id = ${c.gymId} and active`;
  if (!plan) throw new AppError("bad_plan", "Choose one of your gym's plans.");
  if (plan.price === 0 && !isBoss(c)) throw new AppError("forbidden", `Only the owner or manager can put someone on ${plan.name}, because it's free.`, 403);
  return plan as unknown as { id: string; name: string; price: number; months: number };
}
async function checkTrainer(c: Actor, id: string) {
  const [t] = await c.tx`select name from staff where id = ${id} and gym_id = ${c.gymId} and role = 'trainer' and active`;
  if (!t) throw new AppError("bad_trainer", "Choose a trainer who works at your gym.");
  return t.name as string;
}
function checkDates(c: Actor, m: { joinDate?: string; dueDate?: string }) {
  if (m.joinDate && (m.joinDate < "1980-01-01" || m.joinDate > addDays(c.today, 366))) throw new AppError("bad_date", "Check the start date.");
  if (m.dueDate && (m.dueDate < addMonths(c.today, -120) || m.dueDate > addMonths(c.today, 37))) throw new AppError("bad_date", "Check the date the next fee is due.");
}

/** Adds a member. With no due date they owe their first fee today. */
export async function createMember(c: Actor, m: NewMember): Promise<string> {
  await checkPlan(c, m.planId);
  if (m.trainerId) await checkTrainer(c, m.trainerId);
  checkDates(c, m);
  if (m.customPrice != null && !isBoss(c)) throw new AppError("forbidden", "Only the owner or manager can set a special price.", 403);
  const join = m.joinDate ?? c.today;
  const due = m.dueDate ?? c.today;
  if (due > c.today && !isBoss(c)) throw new AppError("forbidden", "Only the owner or manager can add someone as already paid. Leave the fee due today and record their payment.", 403);
  // Taking the number first makes two people adding members wait for each other, so a double press is caught below.
  const [{ code }] = await c.tx`select next_number(${c.gymId}, 'member') as code`;
  if (m.phone) {
    const [same] = await samePerson(c, m.name, m.phone);
    if (same?.archivedAt) throw new AppError("was_member", `${same.name} was a member before, with this phone number. Bring them back instead, so their history stays together.`, 409, { memberId: same.id });
    if (same) throw new AppError("duplicate_member", `${same.name} is already a member with this phone number.`, 409, { memberId: same.id });
  } else {
    const [same] = await c.tx`select id, name from members where gym_id = ${c.gymId} and phone is null and lower(name) = lower(${m.name}) and archived_at is null and created_at > now() - interval '1 minute'`;
    if (same && c.role !== "system") throw new AppError("duplicate_member", `${same.name} was added a moment ago. Add a phone number if this is someone else.`, 409, { memberId: same.id });
  }
  const [r] = await c.tx`insert into members ${c.tx({
    gymId: c.gymId, code, name: m.name, phone: m.phone, gender: m.gender ?? null, planId: m.planId, customPrice: m.customPrice ?? null, trainerId: m.trainerId ?? null,
    joinDate: join, dueDate: due, anchorDay: dayOf(due), optIn: m.optIn, optInAt: m.optIn ? now().toISOString() : null, lang: m.lang, notes: m.notes ?? "",
  })} returning id`;
  await event(c, r.id, "joined", null, `Number ${code}`);
  await audit(c, "Added member", `${m.name} · number ${code}${m.customPrice != null ? ` · special price PKR ${m.customPrice.toLocaleString("en-PK")}` : ""}${due > c.today ? ` · added as paid until ${fmtLongDate(due)}` : ""}`, "member", r.id);
  return r.id;
}

export type MemberChanges = Partial<Pick<NewMember, "name" | "phone" | "gender" | "planId" | "customPrice" | "trainerId" | "optIn" | "lang" | "notes" | "joinDate">>;
/** Changes someone's details. A new plan or price counts from their next fee; the due date and past payments stay as they are. */
export async function updateMember(c: Actor, id: string, p: MemberChanges) {
  const m = await lock(c, id);
  const set: Record<string, unknown> = {};
  const said: string[] = [];
  const put = (key: keyof MemberChanges, words: string) => {
    if (p[key] === undefined || p[key] === m[key]) return false;
    set[key] = p[key];
    if (words) said.push(words);
    return true;
  };
  checkDates(c, p);
  put("name", `name was ${m.name}`);
  put("phone", p.phone ? "phone number" : "phone number removed");
  if ((set.name || set.phone) && (p.phone ?? m.phone)) {
    const [same] = await samePerson(c, p.name ?? m.name, (p.phone ?? m.phone) as string, id);
    if (same) throw new AppError("duplicate_member", `${same.name} is already ${same.archivedAt ? "in your records" : "a member"} with this phone number.`, 409, { memberId: same.id });
  }
  put("gender", "gender");
  put("notes", "notes");
  put("lang", "message language");
  put("joinDate", `member since ${p.joinDate ? fmtLongDate(p.joinDate) : ""}`);
  if (put("optIn", p.optIn ? "agreed to WhatsApp messages" : "no more WhatsApp messages")) set.optInAt = p.optIn ? now().toISOString() : null;
  if (p.trainerId !== undefined && p.trainerId !== m.trainerId) put("trainerId", p.trainerId ? `trainer ${await checkTrainer(c, p.trainerId)}` : "no trainer");

  if (p.planId && p.planId !== m.planId) {
    const plan = await checkPlan(c, p.planId);
    const [old] = await c.tx`select name, price, months from plans where id = ${m.planId}`;
    if (!isBoss(c) && cheaperPlan(plan, old as unknown as typeof plan)) throw new AppError("forbidden", `Only the owner or manager can move someone to a cheaper plan. ${plan.name} costs less than ${old.name}.`, 403);
    // A special price belongs to the old plan: PKR 3,000 a month must not turn into PKR 3,000 a year.
    if (m.customPrice != null && p.customPrice === undefined) {
      if (!isBoss(c)) throw new AppError("forbidden", `${m.name} has a special price. Ask the owner or manager to change the plan.`, 403);
      set.customPrice = null;
      said.push("special price removed");
    }
    put("planId", `plan ${old.name} → ${plan.name}`);
    await event(c, id, "plan", null, `${old.name} → ${plan.name}`);
  }
  if (p.customPrice !== undefined && p.customPrice !== m.customPrice) {
    if (!isBoss(c)) throw new AppError("forbidden", "Only the owner or manager can set a special price.", 403);
    put("customPrice", p.customPrice === null ? "special price removed" : `special price PKR ${p.customPrice.toLocaleString("en-PK")}`);
  }
  if (!Object.keys(set).length) return;
  await c.tx`update members set ${c.tx(set as Record<string, any>)} where id = ${id}`;
  await audit(c, "Changed member details", `${m.name} · ${said.join(", ")}`, "member", id);
}

/** Someone left. Their history stays, the door closes and unsent fee reminders are dropped. */
export async function archive(c: Actor, id: string, reason: string) {
  mustBeBoss(c, "mark someone as left");
  const m = await lock(c, id);
  await c.tx`update members set archived_at = app_now(), override_until = null where id = ${id}`;
  await c.tx`update messages set status = 'skipped', error = 'Left the gym' where gym_id = ${c.gymId} and member_id = ${id} and status = 'todo' and template in ('before','today','overdue')`;
  await event(c, id, "archive", null, reason);
  await audit(c, "Marked as left", `${m.name}${reason ? ` · ${reason}` : ""}`, "member", id);
}
/** Brings someone back with the due date they left with. If that is over 30 days ago, their next payment starts from the day they pay. */
export async function restore(c: Actor, id: string) {
  mustBeBoss(c, "bring someone back");
  const [m] = await c.tx`select name, archived_at from members where id = ${id} and gym_id = ${c.gymId} for update`;
  if (!m) throw notFound("Member");
  if (!m.archivedAt) throw new AppError("not_archived", `${m.name} is already a member.`, 409);
  await c.tx`update members set archived_at = null where id = ${id}`;
  await event(c, id, "restore", null, "");
  await audit(c, "Brought a member back", m.name, "member", id);
}
function mustBeBoss(c: Actor, what: string) {
  if (!isBoss(c)) throw new AppError("forbidden", `Only the owner or manager can ${what}.`, 403);
}

async function event(c: Actor, memberId: string, kind: string, days: number | null, detail: string) {
  await c.tx`insert into membership_events (gym_id, member_id, kind, days, detail, actor, at) values (${c.gymId}, ${memberId}, ${kind}, ${days}, ${detail}, ${c.actor}, app_now())`;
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

const nDays = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/* The next four run only for owners and managers, directly or by approving a request. The database checks this too. */

/** Freezes from today for whole days and moves the due date by the same number, so nobody loses or gains paid days. */
export async function freeze(c: Actor, id: string, days: number, reason: string) {
  mustBeBoss(c, "freeze a membership");
  wholeDays(days, 180);
  const m = await lock(c, id);
  if (m.frozenUntil && m.frozenUntil >= c.today) throw new AppError("already_frozen", `${m.name} is already frozen until ${fmtLongDate(m.frozenUntil)}.`, 409);
  if (diffDays(m.dueDate, c.today) < -30) throw new AppError("lapsed", `${m.name}'s membership has lapsed, so there is nothing to freeze. Their next payment starts it again.`);
  const due = addDays(m.dueDate, days);
  await c.tx`update members set frozen_from = ${c.today}, frozen_until = ${addDays(c.today, days - 1)}, freeze_anchor = ${m.anchorDay}, due_date = ${due}, anchor_day = ${dayOf(due)}, override_until = null where id = ${id}`;
  await event(c, id, "freeze", days, reason);
  await audit(c, "Froze membership", `${m.name} · ${nDays(days)} · fee now due ${fmtLongDate(due)}${reason ? ` · ${reason}` : ""}`, "member", id);
}
/** Ends a freeze today and takes back the days that weren't used. */
export async function unfreeze(c: Actor, id: string) {
  mustBeBoss(c, "end a freeze");
  const m = await lock(c, id);
  if (!m.frozenUntil || m.frozenUntil < c.today) throw new AppError("not_frozen", `${m.name} isn't frozen.`, 409);
  const unused = diffDays(m.frozenUntil, c.today) + 1;
  let due = addDays(m.dueDate, -unused);
  let anchor = dayOf(due);
  if (m.frozenFrom >= c.today && m.freezeAnchor) {
    // Not a single day was used: put them back on their own day, so "the 31st" doesn't become "the 28th".
    anchor = m.freezeAnchor;
    due = [-1, 0, 1].map((n) => addMonths(due, n, anchor)).sort((a, b) => Math.abs(diffDays(a, due)) - Math.abs(diffDays(b, due)))[0];
  }
  await c.tx`update members set frozen_from = null, frozen_until = null, freeze_anchor = null, due_date = ${due}, anchor_day = ${anchor} where id = ${id}`;
  await event(c, id, "unfreeze", unused, "");
  await audit(c, "Ended freeze early", `${m.name} · ${nDays(unused)} not used · fee now due ${fmtLongDate(due)}`, "member", id);
}
export async function extend(c: Actor, id: string, days: number, reason: string) {
  mustBeBoss(c, "extend a membership");
  wholeDays(days, 90);
  if (!reason.trim()) throw new AppError("reason", "Give a reason, so the record makes sense later.");
  const m = await lock(c, id);
  const due = addDays(m.dueDate, days);
  await c.tx`update members set due_date = ${due}, anchor_day = ${dayOf(due)}, freeze_anchor = null where id = ${id}`;
  await event(c, id, "extend", days, reason);
  await audit(c, "Extended membership", `${m.name} · +${nDays(days)} · fee now due ${fmtLongDate(due)} · ${reason}`, "member", id);
}
export async function openDoorFor24h(c: Actor, id: string, reason: string) {
  mustBeBoss(c, "open the door for someone");
  const m = await lock(c, id);
  await c.tx`update members set override_until = app_now() + interval '24 hours' where id = ${id}`;
  await event(c, id, "override", 1, reason);
  await audit(c, "Opened door for 24 hours", `${m.name}${reason ? ` · ${reason}` : ""}`, "member", id);
}
