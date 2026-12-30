import "server-only";
import type { AdminGym, AdminGymDetail, AdminInvoice, AdminOverview, JobHealth } from "@/lib/admin-types";
import { audit } from "../audit";
import type { Session } from "../auth";
import { now } from "../clock";
import { withSystem, type Tx } from "../db";
import { AppError, forbidden, notFound } from "../errors";
import { issueLink } from "./accounts";
import { chatStatus } from "../chat";
import { lastCall, type OutsideService } from "../outside";
import { aiConfigured } from "../receipts/ai";
import { countActive, deliver, extendTrial, markPaid, pauseGym, sendBack, unpauseGym, voidInvoice } from "./billing";
import { emailReady } from "./email";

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
        count(*) filter (where status = 'trialing' and not paused and trial_ends_at < app_now() + interval '4 days')::int as trials_ending,
        count(*) filter (where status in ('active','past_due') and not paused and paid_ever)::int as paying,
        count(*) filter (where status = 'past_due' and not paused)::int as past_due, count(*) filter (where status = 'suspended')::int as stopped, count(*) filter (where paused)::int as paused,
        coalesce(sum(last_amount) filter (where status in ('active','past_due') and not paused and paid_ever), 0)::int as mrr
      from (${GYM_ROWS(tx)}) r`;
    const [w] = await tx`select (select count(*)::int from invoices where status = 'submitted') as invoices, (select count(*)::int from leads where status = 'new') as leads,
      (select count(*)::int from billing_events where outcome in ('no_invoice','wrong_amount','already_paid','void') and resolved_at is null) as problems`;
    return { ...n, waitingInvoices: w.invoices, newLeads: w.leads, paymentProblems: w.problems, health: await jobHealth(tx),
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

/* ---------- changing ---------- */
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
    const [g] = await tx`select 1 from gyms where id = ${gymId}`;
    if (!g) throw notFound("Gym");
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
    await tx`update sessions set gym_id = (select gym_id from staff where user_id = ${a.userId} and active order by created_at limit 1) where id = ${a.id}`;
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
