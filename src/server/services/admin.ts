import "server-only";
import type { AdminGym, AdminGymDetail, AdminInvoice, AdminOverview, AdminSignUps, AdminUsage, JobHealth } from "@/lib/admin-types";
import { addDays, todayIn } from "@/lib/dates";
import { PRICING } from "@/lib/pricing";
import { audit } from "../audit";
import type { Session } from "../auth";
import { now } from "../clock";
import { withSystem, type Tx } from "../db";
import { env } from "../env";
import { AppError, forbidden, notFound } from "../errors";
import { issueLink } from "./accounts";
import { chatStatus } from "../chat";
import { lastCall, type OutsideService } from "../outside";
import { aiConfigured } from "../receipts/ai";
import { countActive, deliver, extendTrial, markPaid, pauseGym, sendBack, unpauseGym, voidInvoice } from "./billing";
import { emailReady } from "./email";
import { openGym } from "./gyms";

/*
 * The platform admin area: how Nafaro's own team runs the service. Every change writes one line in
 * admin_log, and one in the gym's own audit trail when it concerns a gym, so the owner sees it too.
 */
export const VISIT_MINUTES = 60;
const JOB_NAMES = ["inbox", "reminders", "summary", "billing", "cleanup"];
const CLOCK_LATE_MINUTES = 30;

type Admin = Pick<Session, "id" | "userId" | "name">;
const gymActor = (a: Admin) => ({ userId: a.userId, actor: `${a.name} (Nafaro)` });

async function log(tx: Tx, a: Admin, action: string, detail: string, gymId: string | null = null) {
  await tx`insert into admin_log (at, admin_user_id, admin_name, gym_id, gym_name, action, detail)
    values (app_now(), ${a.userId}, ${a.name}, ${gymId}, (select name from gyms where id = ${gymId}), ${action}, ${detail})`;
}

/* ---------- reading ---------- */
const GYM_ROWS = (tx: Tx) => tx`
  select g.id, g.name, g.area, g.city, g.created_at, g.suspended as paused, b.plan, b.status, b.trial_ends_at, b.current_period_end, b.cancel_at_period_end,
    coalesce(m.total, 0) as members, coalesce(m.active, 0) as active_members, o.name as owner_name, o.phone as owner_phone, o.email as owner_email,
    greatest(a.seen, y.last) as last_activity, coalesce(i.owed, 0) as owed, i.last_amount, coalesce(i.paid_ever, false) as paid_ever
  from gyms g join subscriptions b on b.gym_id = g.id
  left join lateral (select count(*) filter (where s.status <> 'archived')::int as total, count(*) filter (where s.status in ('active','due_soon','due_today','overdue'))::int as active from member_state s where s.gym_id = g.id) m on true
  left join lateral (select f.name, u.phone, u.email from staff f join users u on u.id = f.user_id where f.gym_id = g.id and f.role = 'owner' and f.active order by f.created_at limit 1) o on true
  left join lateral (select max(x.last_seen_at) as seen from sessions x join staff f on f.user_id = x.user_id and f.gym_id = x.gym_id where x.gym_id = g.id) a on true
  left join lateral (select max(p.recorded_at) as last from payments p where p.gym_id = g.id) y on true
  left join lateral (select sum(v.amount) filter (where v.status in ('open','submitted'))::int as owed, bool_or(v.status = 'paid' and not v.test_money) as paid_ever,
    (array_agg(v.amount order by v.period_start desc) filter (where v.status <> 'void'))[1] as last_amount from invoices v where v.gym_id = g.id) i on true`;

export const GYM_FILTERS = ["all", "trialing", "active", "past_due", "suspended", "cancelled", "paused"] as const;
export async function listGyms(q: string, status: (typeof GYM_FILTERS)[number]): Promise<AdminGym[]> {
  const like = `%${q.trim().replace(/[\\%_]/g, "\\$&")}%`;
  const digits = q.replace(/\D/g, "").replace(/^(0092|92|0)/, "");
  return withSystem(async (tx) => (await tx`
    select * from (${GYM_ROWS(tx)}) r
    where ${status === "all" ? tx`true` : status === "paused" ? tx`paused` : tx`status = ${status}`}
      and (${!q.trim()} or name ilike ${like} or city ilike ${like} or area ilike ${like} or owner_name ilike ${like} or owner_email ilike ${like} ${digits.length >= 4 ? tx`or owner_phone like ${`%${digits}%`}` : tx``})
    order by created_at desc limit 500`) as unknown as AdminGym[]);
}

export async function jobHealth(tx: Tx): Promise<JobHealth> {
  const [{ last }] = await tx`select max(started_at) as last from job_runs`;
  const rows = await tx`
    select distinct on (job) job, started_at, finished_at, ok, detail,
      (select max(started_at) from job_runs o where o.job = r.job and o.ok) as last_ok,
      (select count(*)::int from job_runs f where f.job = r.job and f.ok = false and f.started_at > app_now() - interval '24 hours') as failures24
    from job_runs r order by job, started_at desc, id desc`;
  return {
    lastTick: last ?? null,
    clockStopped: !last || now().getTime() - Date.parse(last) > CLOCK_LATE_MINUTES * 60_000,
    jobs: JOB_NAMES.map((name) => {
      const r = rows.find((x) => x.job === name);
      return { job: name, startedAt: r?.startedAt ?? null, finishedAt: r?.finishedAt ?? null, ok: r?.ok ?? null, lastOk: r?.lastOk ?? null, failures24: r?.failures24 ?? 0, error: r?.ok === false ? String(r.detail?.error ?? "Failed") : null };
    }),
  };
}

export async function overview(): Promise<AdminOverview> {
  return withSystem(async (tx) => {
    const [n] = await tx`
      select count(*)::int as gyms, count(*) filter (where status = 'trialing' and not paused)::int as trials,
        count(*) filter (where status = 'trialing' and not paused and trial_ends_at < app_now() + interval '1 day')::int as trials_ending,
        count(*) filter (where status in ('active','past_due') and not paused and paid_ever)::int as paying,
        count(*) filter (where status = 'past_due' and not paused)::int as past_due, count(*) filter (where status = 'suspended')::int as stopped, count(*) filter (where paused)::int as paused,
        coalesce(sum(last_amount) filter (where status in ('active','past_due') and not paused and paid_ever), 0)::int as mrr
      from (${GYM_ROWS(tx)}) r`;
    const [w] = await tx`select (select count(*)::int from invoices where status = 'submitted') as invoices, (select count(*)::int from leads where status = 'new') as leads, (select count(*)::int from gyms where approval = 'waiting') as signups,
      (select count(*)::int from billing_events where outcome in ('no_invoice','wrong_amount','already_paid','void') and resolved_at is null) as problems`;
    return { ...n, waitingInvoices: w.invoices, newLeads: w.leads, waitingSignUps: w.signups, paymentProblems: w.problems, health: await jobHealth(tx),
      services: [{ id: "chat", on: chatStatus().mode === "ai" }, { id: "receipts", on: aiConfigured() }, { id: "email", on: emailReady() }].map((s) => ({ ...s, last: lastCall(s.id as OutsideService) })) } as unknown as AdminOverview;
  });
}

export async function gymDetail(id: string): Promise<AdminGymDetail> {
  return withSystem(async (tx) => {
    const [g] = await tx`select * from (${GYM_ROWS(tx)}) r where id = ${id}`;
    if (!g) throw notFound("Gym");
    const [x] = await tx`select g.slug, g.timezone, g.suspended_reason, b.cancel_reason, b.current_period_start from gyms g join subscriptions b on b.gym_id = g.id where g.id = ${id}`;
    return {
      ...g, ...x,
      activeNow: await countActive(tx, id),
      staff: await tx`select s.id, s.name, s.role, s.active, s.joined_at is not null as joined, u.phone, u.email, u.totp_enabled as two_step,
        (select max(last_seen_at) from sessions z where z.user_id = s.user_id and z.gym_id = s.gym_id) as last_active from staff s join users u on u.id = s.user_id where s.gym_id = ${id} order by s.created_at`,
      invoices: await tx`select id, number, plan, period_start, period_end, active_members, amount, status, issued_at, due_date, method, ref, submitted_at, sent_back_reason, paid_at, note, test_money from invoices where gym_id = ${id} order by issued_at desc, number desc`,
      visits: await tx`select id, admin_name, reason, started_at, expires_at, ended_at from support_access where gym_id = ${id} order by started_at desc limit 20`,
      log: await tx`select id, at, admin_name, gym_name, action, detail from admin_log where gym_id = ${id} order by at desc, id desc limit 50`,
      devices: await tx`select name, model, active, last_seen_at from devices where gym_id = ${id} order by created_at`,
      emailReady: emailReady(),
    } as unknown as AdminGymDetail;
  });
}

export const listInvoices = (status: "submitted" | "open" | "all") => withSystem(async (tx) => ({
  invoices: (await tx`
    select i.id, i.gym_id, g.name as gym, i.number, i.plan, i.period_start, i.period_end, i.active_members, i.amount, i.status, i.issued_at, i.due_date, i.method, i.ref, i.submitted_at, i.submitted_name, i.sent_back_reason, i.paid_at, i.note, i.test_money
    from invoices i join gyms g on g.id = i.gym_id where ${status === "all" ? tx`true` : tx`i.status = ${status}`}
    order by ${status === "submitted" ? tx`i.submitted_at` : status === "open" ? tx`i.due_date` : tx`i.issued_at desc`} limit 300`) as unknown as AdminInvoice[],
  problems: await tx`select e.provider, e.event_id, g.name as gym, i.number, e.amount, i.amount as expected, e.payment_ref, e.outcome, e.received_at from billing_events e left join gyms g on g.id = e.gym_id left join invoices i on i.id = e.invoice_id
    where e.outcome in ('no_invoice','wrong_amount','already_paid','void') and e.resolved_at is null order by e.received_at`,
}));
export const listLeads = () => withSystem((tx) => tx`select id, name, gym, phone, email, city, members, note, source, status, created_at from leads order by (status = 'new') desc, created_at desc limit 500`);
export const adminLog = () => withSystem((tx) => tx`select id, at, admin_name, gym_name, action, detail from admin_log order by at desc, id desc limit 200`);

const ZONE = "Asia/Karachi";

/** Everyone who signed up: first those who wait, the longest wait on top, then the ones turned down, then the newest activated. */
export const listSignUps = () => withSystem(async (tx): Promise<AdminSignUps> => {
  const rows = (await tx`
    select g.id, g.name, g.area, g.city, g.created_at, g.approval, g.approved_at, g.declined_reason, g.signup_source as source, o.name as owner_name, u.phone as owner_phone, u.email as owner_email,
      (select max(l.created_at) from leads l where l.phone = u.phone) as asked_demo_at
    from gyms g join lateral (select f.name, f.user_id from staff f where f.gym_id = g.id and f.role = 'owner' order by f.created_at limit 1) o on true join users u on u.id = o.user_id
    where g.approval <> 'open' or g.approved_at is not null
    order by g.approval = 'waiting' desc, case when g.approval = 'waiting' then g.created_at end, coalesce(g.approved_at, g.created_at) desc limit 500`) as unknown as AdminSignUps["waiting"];
  return { waiting: rows.filter((r) => r.approval === "waiting"), declined: rows.filter((r) => r.approval === "declined"), opened: rows.filter((r) => r.approval === "open").slice(0, 50), emailReady: emailReady() };
});

/** Visits to the website, sign-ups, and how much the gyms use the dashboard. `days` includes today. */
export const usage = (days: number) => withSystem(async (tx): Promise<AdminUsage> => {
  const today = todayIn(ZONE, now()), from = addDays(today, 1 - days);
  const at = tx`${from}::date::timestamp at time zone ${ZONE}`;
  const perDay = (table: "gyms" | "leads") => tx`select (created_at at time zone ${ZONE})::date as day, count(*)::int as n from ${tx(table)} where created_at >= ${at} group by 1`;
  const visits = await tx`select day, sum(visits)::int as visits, sum(views)::int as views from site_visits where day >= ${from} group by 1`;
  const signUps = await perDay("gyms"), demos = await perDay("leads");
  const on = (rows: readonly Record<string, any>[], day: string) => rows.find((r) => r.day === day);
  const [since] = await tx`select (select min(day) from site_visits) as site, (select min(day) from use_days) as gyms`;
  const [n] = await tx`select count(*) filter (where approved_at >= ${at})::int as activated from gyms`;
  const [p] = await tx`select count(*)::int as n from (select min(paid_at) as first from invoices where status = 'paid' and not test_money group by gym_id) x where first >= ${at}`;
  const [d] = await tx`select coalesce(sum(visits) filter (where device = 'phone'), 0)::int as phone, coalesce(sum(visits), 0)::int as total from site_visits where day >= ${from}`;
  const [a] = await tx`select count(distinct gym_id) filter (where day >= ${addDays(today, -6)})::int as week, count(distinct gym_id) filter (where day = ${today})::int as today from use_days`;
  return {
    days, since: { site: since.site, gyms: since.gyms },
    byDay: Array.from({ length: days }, (_, i) => { const day = addDays(from, i); return { day, visits: on(visits, day)?.visits ?? 0, views: on(visits, day)?.views ?? 0, signUps: on(signUps, day)?.n ?? 0, demos: on(demos, day)?.n ?? 0 }; }),
    activated: n.activated, firstPaid: p.n, phoneShare: d.total ? Math.round((d.phone / d.total) * 100) : null, openedToday: a.today, openedThisWeek: a.week,
    sources: await tx`select source, sum(visits)::int as n from site_visits where day >= ${from} group by 1 having sum(visits) > 0 order by 2 desc, 1` as unknown as AdminUsage["sources"],
    pages: await tx`select page, sum(views)::int as n from site_visits where day >= ${from} group by 1 order by 2 desc, 1` as unknown as AdminUsage["pages"],
    gyms: await tx`
      select g.id, g.name, g.city, b.status, g.suspended as paused, coalesce(d.days, 0) as days, coalesce(d.people, 0) as people, l.last, coalesce(m.n, 0) as members, coalesce(p.n, 0) as payments, coalesce(k.n, 0) as check_ins, coalesce(w.n, 0) as messages
      from gyms g join subscriptions b on b.gym_id = g.id
      left join lateral (select count(distinct day)::int as days, count(distinct user_id)::int as people from use_days where gym_id = g.id and day >= ${from}) d on true
      left join lateral (select max(day) as last from use_days where gym_id = g.id) l on true
      left join lateral (select count(*)::int as n from members where gym_id = g.id and created_at >= ${at}) m on true
      left join lateral (select count(*)::int as n from payments where gym_id = g.id and recorded_at >= ${at}) p on true
      left join lateral (select count(*)::int as n from checkins where gym_id = g.id and at >= ${at}) k on true
      left join lateral (select count(*)::int as n from messages where gym_id = g.id and sent_at >= ${at}) w on true
      where g.approval = 'open' order by days desc, l.last desc nulls last, payments desc, g.name limit 500` as unknown as AdminUsage["gyms"],
  };
});

/* ---------- changing ---------- */
/**
 * Lets a new gym in: its dashboard opens and its free days start now. Also for one that was turned down before.
 * The owner gets an email when they gave one and email works; the admin screen offers the words to send by hand as well.
 */
export async function activateGym(a: Admin, gymId: string) {
  const mail = await withSystem(async (tx) => {
    const [g] = await tx`select name, approval from gyms where id = ${gymId} for update`;
    if (!g) throw notFound("Gym");
    if (g.approval === "open") throw new AppError("already", "This gym is already active.", 409);
    const { trialEndsAt } = await openGym(tx, gymId);
    await audit({ tx, gymId, ...gymActor(a) }, "Activated this gym", `${PRICING.trialDays} free days, to ${todayIn(ZONE, new Date(trialEndsAt))}`);
    await log(tx, a, "Activated a gym", `${PRICING.trialDays} free days`, gymId);
    const [u] = await tx`select u.name, u.email from staff f join users u on u.id = f.user_id where f.gym_id = ${gymId} and f.role = 'owner' and f.active and u.email is not null and not u.disabled limit 1`;
    return u && { to: u.email as string, subject: `${g.name} is ready on Nafaro`, text: `Hi ${u.name},\n\nYour Nafaro account for ${g.name} is open, and your ${PRICING.trialDays} free days start today. Every feature is included.\n\nSign in here:\n${env.appUrl}/login\n\nNafaro` };
  });
  return { mail };
}
/** Turns a sign-up down. Nothing is deleted, and it can still be activated later. The reason stays with Nafaro's team. */
export const declineGym = (a: Admin, gymId: string, reason: string) => withSystem(async (tx) => {
  const r = await tx`update gyms set approval = 'declined', declined_reason = ${reason} where id = ${gymId} and approval = 'waiting' returning id`;
  if (!r.length) throw new AppError("not_waiting", "This gym isn't waiting any more.", 409);
  await log(tx, a, "Turned down a sign-up", reason, gymId);
});

export type GymAction = { action: "extend_trial"; days: number; reason: string } | { action: "pause" | "reopen"; reason: string };
export async function actOnGym(a: Admin, gymId: string, i: GymAction) {
  await withSystem(async (tx) => {
    const who = gymActor(a);
    if (i.action === "extend_trial") {
      const until = await extendTrial(tx, gymId, who, i.days);
      await log(tx, a, "Extended free trial", `+${i.days} days, to ${until.slice(0, 10)}${i.reason ? ` · ${i.reason}` : ""}`, gymId);
    } else if (i.action === "pause") {
      await pauseGym(tx, gymId, who, i.reason);
      await log(tx, a, "Paused gym", i.reason, gymId);
    } else {
      await unpauseGym(tx, gymId, who, i.reason);
      await log(tx, a, "Opened gym again", i.reason, gymId);
    }
  });
}

export type InvoiceAction = { action: "paid"; ref?: string | null; note: string } | { action: "send_back" | "void"; reason: string };
export async function actOnInvoice(a: Admin, id: string, i: InvoiceAction) {
  const mails = await withSystem(async (tx) => {
    const who = gymActor(a);
    if (i.action === "paid") {
      const r = await markPaid(tx, id, { by: who.actor, userId: a.userId, ref: i.ref });
      await log(tx, a, "Marked invoice paid", `${r.number}${i.note ? ` · ${i.note}` : ""}`, r.gymId);
      return [];
    }
    if (i.action === "send_back") {
      const r = await sendBack(tx, id, who, i.reason);
      await log(tx, a, "Sent invoice back", `${r.number} · ${i.reason}`, r.gymId);
      return r.mails;
    }
    const r = await voidInvoice(tx, id, who, i.reason);
    await log(tx, a, "Cancelled invoice", `${r.number} · ${i.reason}`, r.gymId);
    return [];
  });
  await deliver(mails);
}

export async function resolveProblem(a: Admin, provider: string, eventId: string, note: string) {
  await withSystem(async (tx) => {
    const [e] = await tx`update billing_events set resolved_at = app_now(), resolved_by = ${a.name} where provider = ${provider} and event_id = ${eventId} and resolved_at is null returning gym_id, payment_ref`;
    if (!e) throw notFound("Payment");
    await log(tx, a, "Dealt with an online payment", `${e.paymentRef} · ${note}`, e.gymId);
  });
}

/** Lets this admin look inside one gym for an hour. The role "support" can only read, in the app and in the database. */
export async function startVisit(a: Admin, gymId: string, reason: string) {
  await withSystem(async (tx) => {
    const [g] = await tx`select approval from gyms where id = ${gymId}`;
    if (!g) throw notFound("Gym");
    if (g.approval !== "open") throw new AppError("not_activated", "This gym hasn't been activated, so there is nothing to look at yet.");
    const [own] = await tx`select 1 from staff where gym_id = ${gymId} and user_id = ${a.userId} and active`;
    if (own) throw new AppError("own_gym", "You work in this gym, so open it the usual way.");
    await endVisits(tx, a);
    await tx`insert into support_access (gym_id, admin_user_id, admin_name, reason, expires_at) values (${gymId}, ${a.userId}, ${a.name}, ${reason}, now() + make_interval(mins => ${VISIT_MINUTES}))`;
    await tx`update sessions set gym_id = ${gymId} where id = ${a.id}`;
    await audit({ tx, gymId, ...gymActor(a) }, "Started a support visit", `Can look, not change anything, for up to an hour · ${reason}`);
    await log(tx, a, "Started a support visit", reason, gymId);
  });
}
async function endVisits(tx: Tx, a: Admin) {
  const open = await tx`update support_access set ended_at = now() where admin_user_id = ${a.userId} and ended_at is null and expires_at > now() returning gym_id`;
  for (const v of open) {
    await audit({ tx, gymId: v.gymId, ...gymActor(a) }, "Ended a support visit");
    await log(tx, a, "Ended a support visit", "", v.gymId);
  }
}
export async function endVisit(a: Admin) {
  await withSystem(async (tx) => {
    await endVisits(tx, a);
    await tx`update sessions set gym_id = (select f.gym_id from staff f join gyms g on g.id = f.gym_id and g.approval = 'open' where f.user_id = ${a.userId} and f.active order by f.created_at limit 1) where id = ${a.id}`;
  });
}
/** The owner can end a visit themselves, from Settings. */
export async function endVisitAsOwner(gymId: string, who: { userId: string; actor: string }, id: string) {
  await withSystem(async (tx) => {
    const [v] = await tx`update support_access set ended_at = now() where id = ${id} and gym_id = ${gymId} and ended_at is null and expires_at > now() returning admin_name`;
    if (!v) throw new AppError("ended", "This visit is already over.", 409);
    await audit({ tx, gymId, userId: who.userId, actor: who.actor }, "Ended a support visit", v.adminName);
  });
}

/** For an owner who can't get in and has no email to reset it with. The admin passes the link on after checking who they are. */
export async function ownerResetLink(a: Admin, gymId: string, staffId: string, reason: string) {
  return withSystem(async (tx) => {
    const [s] = await tx`select s.name, s.role, s.active, u.id as user_id, u.email, u.is_platform_admin, u.disabled from staff s join users u on u.id = s.user_id where s.id = ${staffId} and s.gym_id = ${gymId}`;
    if (!s) throw notFound("Owner");
    if (s.role !== "owner" || !s.active) throw new AppError("not_owner", "This is only for owners. The owner makes links for everyone else under Settings.");
    if (s.isPlatformAdmin || s.disabled) throw forbidden("This account can't be reset here.");
    if (s.email && emailReady()) throw new AppError("has_email", "This owner has an email address, so they can use Forgot password on the sign-in page.");
    const url = await issueLink(tx, { userId: s.userId, kind: "reset", hours: 1, by: a.userId });
    await audit({ tx, gymId, ...gymActor(a) }, "Made a new password link for the owner", `${s.name} · ${reason}`);
    await log(tx, a, "Made a password link for an owner", `${s.name} · ${reason}`, gymId);
    return { url };
  });
}

export async function setLeadStatus(a: Admin, id: string, status: string) {
  await withSystem(async (tx) => {
    const [l] = await tx`select name, status from leads where id = ${id} for update`;
    if (!l) throw notFound("Lead");
    if (l.status === status) return;
    await tx`update leads set status = ${status} where id = ${id}`;
    await log(tx, a, "Changed a lead", `${l.name} · ${l.status} → ${status}`);
  });
}
