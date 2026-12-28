import "server-only";
import { addDays, addMonths, todayIn } from "@/lib/dates";
import { looksClean } from "@/lib/inbox";
import type { CashDay, Dashboard, Ledger, LedgerRow, LedgerTotals, SetupStep } from "@/lib/money";
import type { AuditEntry } from "@/lib/types";
import { latinDigits, normaliseRef } from "@/lib/renewal";
import type { Tx } from "../db";
import { AppError, notFound } from "../errors";
import { listInbox } from "./inbox";
import { summaryText } from "./summary";

/** What a report needs to know. Works for a signed-in person and for jobs, so every query names the gym. */
export interface Scope { tx: Tx; gymId: string; timezone: string; today: string }

/* ---------- the gym's calendar ---------- */
export const monthOf = (day: string) => day.slice(0, 7);
const nextMonth = (month: string) => addMonths(`${month}-01`, 1);
/** The moment a calendar day starts on the gym's wall clock. */
const at = (s: Scope, day: string) => s.tx`(${day}::date::timestamp at time zone ${s.timezone})`;
const between = (s: Scope, col: string, from: string, before: string) => s.tx`${s.tx(col)} >= ${at(s, from)} and ${s.tx(col)} < ${at(s, before)}`;
const inMonth = (s: Scope, col: string, month: string) => between(s, col, `${month}-01`, nextMonth(month));
const onDay = (s: Scope, col: string, day: string) => s.tx`${s.tx(col)} >= ${at(s, day)} and ${s.tx(col)} < ((${day}::date + 1)::timestamp at time zone ${s.timezone})`;

/* ---------- money: the only definitions of these three words ---------- */
/**
 * COLLECTED in a month: every confirmed payment whose "paid at" moment falls in that month on the gym's
 * own clock, whatever months it pays for. Part payments and advance payments count in full on the day
 * they arrive. A reversed payment stops counting, in the month it was paid.
 *
 * OUTSTANDING this month: what current members still have to pay by the last day of this month.
 * For each member: (own price, or the plan's price) × (fees that fall due by month end) − part payments
 * + anything owed from before, never less than zero. Late fees from last month are included.
 * Left out: members who have left, lapsed members (over 30 days late) and members who are frozen today;
 * we don't expect money from them right now.
 *
 * EXPECTED this month: collected + outstanding.
 */
export async function monthMoney(s: Scope) {
  const month = monthOf(s.today);
  const [c] = await s.tx`select coalesce(sum(amount), 0) as amount from payments where gym_id = ${s.gymId} and status = 'confirmed' and ${inMonth(s, "paid_at", month)}`;
  const [o] = await s.tx`
    select coalesce(sum(owed), 0) as amount, count(*) filter (where owed > 0) as members from (
      select greatest(0, st.price::bigint * f.fees - m.credit) as owed
      from members m join plans p on p.id = m.plan_id join member_state st on st.member_id = m.id
      cross join lateral (select greatest(0,
        ((extract(year from ${s.today}::date) - extract(year from m.due_date)) * 12 + extract(month from ${s.today}::date) - extract(month from m.due_date))::int + p.months) / p.months as fees) f
      where m.gym_id = ${s.gymId} and st.status not in ('archived', 'lapsed', 'frozen')) x`;
  return { collected: Number(c.amount), outstanding: Number(o.amount), outstandingCount: Number(o.members), expected: Number(c.amount) + Number(o.amount) };
}

/** The day's counts. */
export async function dayNumbers(s: Scope) {
  const [p] = await s.tx`select count(*) as paid, coalesce(sum(amount) filter (where method = 'cash'), 0) as cash, coalesce(sum(amount) filter (where method <> 'cash'), 0) as digital
    from payments where gym_id = ${s.gymId} and status = 'confirmed' and ${onDay(s, "paid_at", s.today)}`;
  const [m] = await s.tx`select
      count(*) filter (where st.status in ('active','due_soon','due_today')) as active, count(*) filter (where st.status = 'frozen') as frozen,
      count(*) filter (where st.status in ('due_soon','due_today')) as due_week, count(*) filter (where st.status = 'due_today') as due_today,
      count(*) filter (where st.status = 'overdue') as overdue, count(*) filter (where st.status = 'overdue' and not st.access) as paused
    from members m join member_state st on st.member_id = m.id where m.gym_id = ${s.gymId}`;
  const [v] = await s.tx`select count(*) filter (where result = 'allowed') as visits, count(*) filter (where result = 'blocked') as blocked from checkins where gym_id = ${s.gymId} and ${onDay(s, "at", s.today)}`;
  const [i] = await s.tx`select count(*) as pending, coalesce(sum(amount), 0) as amount from inbox_items where gym_id = ${s.gymId} and status = 'pending'`;
  return {
    paid: Number(p.paid), cash: Number(p.cash), digital: Number(p.digital), visits: Number(v.visits), blocked: Number(v.blocked),
    active: Number(m.active), frozen: Number(m.frozen), dueWeek: Number(m.dueWeek), dueToday: Number(m.dueToday), overdue: Number(m.overdue), paused: Number(m.paused),
    inbox: { pending: Number(i.pending), amount: Number(i.amount) },
  };
}
/* ---------- Today ---------- */
const USUAL_DAYS = 30;
const NUDGE_ROWS = 100;

export async function dashboard(s: Scope, totals: boolean, role: string): Promise<Dashboard> {
  const { tx } = s;
  const [g] = await tx`select raast_id, daily_summary, daily_summary_time, created_at > app_now() - interval '45 days' as young from gyms where id = ${s.gymId}`;
  const n = await dayNumbers(s);
  // Warnings are worked out when the inbox is read, so ask the inbox itself.
  const clean = n.inbox.pending ? (await listInbox(tx, s.gymId, { done: false })).items.filter(looksClean).length : 0;

  // Due today and overdue, longest overdue first. Lapsed members are win-back, not a nudge.
  const nudge = await tx`
    select m.id, m.name, m.due_date, st.status, st.access, greatest(0, st.price - m.credit) as owed, m.phone is not null and m.opt_in as can_message, r.last_reminder, count(*) over () as n
    from members m join member_state st on st.member_id = m.id
    left join lateral (select jsonb_build_object('template', x.template, 'status', x.status, 'at', coalesce(x.sent_at, x.created_at)) as last_reminder
      from messages x where x.member_id = m.id and x.template in ('before','today','overdue') and x.status not in ('skipped','failed') order by x.created_at desc limit 1) r on true
    where m.gym_id = ${s.gymId} and st.status in ('due_today','overdue') order by m.due_date, m.name limit ${NUDGE_ROWS}`;

  // Check-ins by hour today, and the average over the days before it (up to 30, fewer for a newer gym).
  const hours = await tx`select extract(hour from c.at at time zone ${s.timezone})::int as h, c.at >= ${at(s, s.today)} as today, count(*) as n
    from checkins c where c.gym_id = ${s.gymId} and c.result = 'allowed' and c.at >= ((${s.today}::date - ${USUAL_DAYS}::int)::timestamp at time zone ${s.timezone}) and c.at < ((${s.today}::date + 1)::timestamp at time zone ${s.timezone}) group by 1, 2`;
  const [first] = await tx`select ${s.today}::date - (min(at) at time zone ${s.timezone})::date as days from checkins where gym_id = ${s.gymId} and result = 'allowed'`;
  const days = Math.min(USUAL_DAYS, Number(first.days ?? 0));
  const counts = Array<number>(24).fill(0), usual = Array<number>(24).fill(0);
  for (const r of hours) if (r.today) counts[r.h] = Number(r.n); else usual[r.h] = Number(r.n) / Math.max(1, days);
  const [{ hour }] = await tx`select extract(hour from app_now() at time zone ${s.timezone})::int as hour`;

  // "Coming less often" only means something once there are 30 days of check-ins to look at. Same rule as comingLess in lib/members.ts, which the member list uses.
  let quiet: number | null = null;
  if (days >= USUAL_DAYS) {
    const [q] = await tx`select count(*) as n from members m join member_state st on st.member_id = m.id
      where m.gym_id = ${s.gymId} and st.status in ('active','due_soon','due_today') and m.join_date <= ${s.today}::date - 14
        and exists (select 1 from checkins c where c.member_id = m.id and c.result = 'allowed')
        and (select count(*) from checkins c where c.member_id = m.id and c.result = 'allowed' and c.at > app_now() - interval '30 days') <= 3`;
    quiet = Number(q.n);
  }
  const requests = await tx`select a.id, a.kind, a.member_id, m.name as member_name, a.payload, a.reason, a.requested_name, a.status, a.decided_name, a.created_at, a.decided_at
    from approvals a join members m on m.id = a.member_id where a.gym_id = ${s.gymId} and a.status = 'pending' order by a.created_at limit 5`;

  return {
    money: totals ? await monthMoney(s) : null,
    paidToday: n.paid,
    inbox: { pending: n.inbox.pending, clean, flagged: n.inbox.pending - clean, amount: totals ? n.inbox.amount : null },
    members: { active: n.active, frozen: n.frozen, dueWeek: n.dueWeek, dueToday: n.dueToday, overdue: n.overdue, paused: n.paused, quiet },
    nudge: { rows: nudge.map(({ n: _n, ...r }) => r) as Dashboard["nudge"]["rows"], total: Number(nudge[0]?.n ?? 0) },
    checkins: { today: n.visits, blocked: n.blocked, hour, counts, usual },
    summary: totals ? { text: await summaryText(tx, s.gymId, s.today), time: g.dailySummaryTime, on: g.dailySummary } : null,
    requests: requests as unknown as Dashboard["requests"],
    audit: totals ? (await auditPage(s, { limit: 7 })).rows : null,
    setup: totals ? await setupSteps(s, g as any, role) : null,
  };
}

/** Getting started. Each step ticks itself from what is really in the gym; the list goes away once all are done or the gym is 45 days old with members in it. */
async function setupSteps(s: Scope, g: { raastId: string; young: boolean }, role: string): Promise<SetupStep[] | null> {
  const [x] = await s.tx`select
    exists (select 1 from members where gym_id = ${s.gymId}) as members,
    (select count(*) > 1 or bool_or(name <> 'Monthly' or price <> 5000 or months <> 1) from plans where gym_id = ${s.gymId}) as plans,
    exists (select 1 from devices where gym_id = ${s.gymId} and active and last_seen_at is not null) as door,
    exists (select 1 from checkins where gym_id = ${s.gymId} and method = 'qr') as qr`;
  const steps: SetupStep[] = [
    ...(role === "manager" ? [] : [{ key: "raast" as const, done: g.raastId.trim() !== "" }]), // only the owner can change it
    { key: "plans", done: !!x.plans || x.members }, // members on the starting plan means its price is right
    { key: "members", done: x.members },
    { key: "door", done: x.door },
    { key: "qr", done: x.qr },
  ];
  return steps.every((t) => t.done) || (!g.young && x.members) ? null : steps;
}

/* ---------- ledger ---------- */
export interface LedgerQuery { month: string | null; day?: string | null; method?: string | null; staff?: string | null; status?: string | null; q?: string | null; page: number; size?: number }

const ledgerCols = (s: Scope) => s.tx`p.id, p.receipt_no, p.member_id, m.name as member_name, m.code as member_code, m.phone as member_phone, p.plan_name, p.price, p.amount, p.discount, p.method, p.ref,
  p.paid_at, p.recorded_at, p.recorded_name, p.source, p.cycles, p.period_from, p.period_to, p.credit_before, p.credit_after, p.status, p.reverse_reason, p.reversed_name, p.reversed_at`;

export async function ledger(s: Scope, q: LedgerQuery, totals: boolean): Promise<Ledger> {
  const { tx } = s;
  const size = q.size ?? 50;
  const month = q.month ?? monthOf(s.today);
  const period = q.day ? onDay(s, "p.paid_at", q.day) : q.month === "all" ? tx`true` : inMonth(s, "p.paid_at", month);
  const filters = tx`p.gym_id = ${s.gymId} and ${period}
    ${q.method === "digital" ? tx`and p.method <> 'cash'` : q.method ? tx`and p.method = ${q.method}` : tx``}
    ${q.staff ? tx`and p.recorded_by = ${q.staff}` : tx``}
    ${q.status ? tx`and p.status = ${q.status}` : tx``}
    ${search(s, q.q)}`;
  const [{ n }] = await tx`select count(*) as n from payments p join members m on m.id = p.member_id where ${filters}`;
  const pages = Math.max(1, Math.ceil(Number(n) / size)), page = Math.min(q.page, pages);
  const rows = await tx`select ${ledgerCols(s)} from payments p join members m on m.id = p.member_id where ${filters} order by p.paid_at desc, p.receipt_no desc limit ${size} offset ${(page - 1) * size}`;
  const staff = await tx`select p.recorded_by as id, max(p.recorded_name) as name from payments p where p.gym_id = ${s.gymId} and p.recorded_by is not null and ${period} group by 1 order by 2`;
  return { rows: rows as unknown as LedgerRow[], total: Number(n), page, pages, month, staff: staff as unknown as Ledger["staff"], totals: totals ? { ...(await ledgerTotals(s, period)), days: await dayTotals(s, period, rows.map((r) => todayIn(s.timezone, new Date(r.paidAt)))) } : null };
}

/** Totals are for the whole month or day, whatever is being searched for, so a filter can't be mistaken for a total. */
async function ledgerTotals(s: Scope, period: any): Promise<Omit<LedgerTotals, "days">> {
  const byMethod = await s.tx`select p.method, coalesce(sum(p.amount) filter (where p.status = 'confirmed'), 0) as amount, count(*) filter (where p.status = 'confirmed') as count,
      coalesce(sum(p.amount) filter (where p.status = 'reversed'), 0) as reversed_amount, count(*) filter (where p.status = 'reversed') as reversed_count
    from payments p where p.gym_id = ${s.gymId} and ${period} group by 1 order by 2 desc`;
  // Cash by the person who took it, on the day it was paid: this is what should be in the drawer.
  const cash = await s.tx`select (p.paid_at at time zone ${s.timezone})::date as date, max(p.recorded_name) as staff, coalesce(sum(p.amount) filter (where p.status = 'confirmed'), 0) as amount,
      count(*) filter (where p.status = 'confirmed') as count, coalesce(sum(p.amount) filter (where p.status = 'reversed'), 0) as reversed_amount, count(*) filter (where p.status = 'reversed') as reversed_count
    from payments p where p.gym_id = ${s.gymId} and p.method = 'cash' and p.amount > 0 and ${period} group by 1, coalesce(p.recorded_by::text, p.recorded_name) order by 1 desc, 2 limit 1000`;
  const sum = (k: string) => byMethod.reduce((a, r) => a + Number(r[k]), 0);
  return {
    amount: sum("amount"), count: sum("count"), reversedAmount: sum("reversedAmount"), reversedCount: sum("reversedCount"),
    byMethod: byMethod.filter((r) => Number(r.count) > 0).map((r) => ({ method: r.method, amount: Number(r.amount), count: Number(r.count) })),
    cash: cash.map((r) => ({ ...r, amount: Number(r.amount), count: Number(r.count), reversedAmount: Number(r.reversedAmount), reversedCount: Number(r.reversedCount) })) as CashDay[],
  };
}

/** What came in on each of these days (newest first), so a list grouped by day can say so even when a day runs over two pages. */
async function dayTotals(s: Scope, period: any, dates: string[]): Promise<LedgerTotals["days"]> {
  if (!dates.length) return [];
  const r = await s.tx`select (p.paid_at at time zone ${s.timezone})::date as date, sum(p.amount) as amount, count(*) as count from payments p
    where p.gym_id = ${s.gymId} and p.status = 'confirmed' and ${period} and ${between(s, "p.paid_at", dates.at(-1)!, addDays(dates[0], 1))} group by 1 order by 1 desc`;
  return r.map((d) => ({ date: d.date, amount: Number(d.amount), count: Number(d.count) }));
}

const like = (v: string) => `%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
/** Name, phone, member number, receipt number or transaction ID. */
function search(s: Scope, raw?: string | null) {
  const v = latinDigits(raw ?? "").trim();
  if (!v) return s.tx``;
  const digits = v.replace(/\D/g, ""), ref = normaliseRef(v);
  const phone = digits.replace(/^(0092|92|0)/, "");
  const whole = /^#?\d{1,9}$/.test(v) ? Number(digits) : -1;
  return s.tx`and (m.name ilike ${like(v)} or p.receipt_no = ${whole} or m.code = ${whole}
    ${phone.length >= 4 && /^[\d\s+()-]+$/.test(v) ? s.tx`or m.phone like ${like(phone)}` : s.tx``}
    ${ref && ref.length >= 4 ? s.tx`or p.ref_norm like ${like(ref)}` : s.tx``})`;
}

export async function onePayment(s: Scope, id: string) {
  const [payment] = await s.tx`select ${ledgerCols(s)} from payments p join members m on m.id = p.member_id where p.id = ${id} and p.gym_id = ${s.gymId}`;
  if (!payment) throw notFound("Payment");
  const [gym] = await s.tx`select name, area, city, owner_phone as phone from gyms where id = ${s.gymId}`;
  return { payment, gym };
}

/* ---------- audit trail ---------- */
export async function auditPage(s: Scope, o: { before?: number | null; q?: string | null; limit?: number }) {
  const limit = o.limit ?? 50;
  const rows = await s.tx`select id, at, actor, action, detail from audit where gym_id = ${s.gymId}
    ${o.before ? s.tx`and id < ${o.before}` : s.tx``}
    ${o.q?.trim() ? s.tx`and (action ilike ${like(o.q.trim())} or detail ilike ${like(o.q.trim())} or actor ilike ${like(o.q.trim())})` : s.tx``}
    order by id desc limit ${limit + 1}`;
  const more = rows.length > limit;
  const page = rows.slice(0, limit) as unknown as AuditEntry[];
  return { rows: page, next: more ? page[page.length - 1].id : null };
}

/** "2026-12" from a query string, checked. */
export function readMonth(v: string | null, all = false): string | null {
  if (!v) return null;
  if (all && v === "all") return "all";
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(v)) throw new AppError("bad_month", "Choose a month, like 2026-12.");
  return v;
}
