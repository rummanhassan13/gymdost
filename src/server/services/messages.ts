import "server-only";
import { isReminder, compose, reminderFits, reminderFor, REMINDERS, TEMPLATES, waUrl, withoutDoor, type Facts } from "@/lib/templates";
import { messageLabel, type AnyTemplate, type Counts, type History, type HistoryItem, type NextResult, type Preview, type Reach, type RemindResult, type SendItem, type SkipReason, type ToSend } from "@/lib/messages";
import type { Lang, TemplateKey } from "@/lib/types";
import { audit } from "../audit";
import { now } from "../clock";
import { idCode, sha256 } from "../crypto";
import type { Tx } from "../db";
import { env } from "../env";
import { AppError, notFound } from "../errors";
import type { GymCtx } from "../http";
import type { Actor } from "./members";
import { summaryText } from "./summary";

/**
 * WhatsApp messages. Nafaro prepares them, a person sends them with one tap from the gym's own phone.
 *
 *   todo     waiting on the list
 *   opened   somebody opened it in WhatsApp. We can't see whether they pressed send there.
 *   skipped  left out by a person (acted_name) or dropped by Nafaro because it no longer applied (error says why)
 *   failed   the number isn't on WhatsApp
 *
 * `delivery` is the one place to change when the gym gets a WhatsApp provider: return that channel with
 * status 'queued', and let a job send what is queued.
 */
const delivery = () => ({ channel: "click", status: "todo" }) as const;

const CLAIM_MINUTES = 5;
const DROP_AFTER_DAYS = 3;
const NOT_ON_WHATSAPP = "Not on WhatsApp";

/** Link where a member sees their fee and uploads a receipt screenshot. No sign-in: the link itself is signed. */
export const payLink = (memberId: string) => `${env.appUrl}/p/${idCode(memberId, "pay")}`;
/** Reminders are prepared once for each fee: this member, this kind, this due date. The reminders job builds the same key in SQL. */
const reminderKey = (memberId: string, key: string, due: string) => `remind:${memberId}:${key}:${due}`;
const rev = (phone: string, body: string) => sha256(`${phone}\n${body}`).slice(0, 16);

/* ---------- wording ---------- */

type Where = Pick<Actor, "tx" | "gymId">;
type Wording = (key: TemplateKey, lang: Lang) => string;
async function gymWording({ tx, gymId }: Where): Promise<Wording> {
  const own = await tx`select key, lang, body from templates where gym_id = ${gymId}`;
  const map = new Map(own.map((t) => [`${t.key}.${t.lang}`, t.body as string]));
  const [door] = await tx`select 1 from devices where gym_id = ${gymId} and active limit 1`;
  return (key, lang) => map.get(`${key}.${lang}`) ?? (key === "overdue" && !door ? withoutDoor(TEMPLATES[key][lang]) : TEMPLATES[key][lang]);
}

async function loadMembers({ tx, gymId }: Where, ids: string[]) {
  return tx`
    select m.id, m.name, m.phone, m.lang, m.opt_in, m.due_date, s.status, s.today::text as today, s.price - m.credit as amount,
      g.name as gym, g.raast_id, g.account_title, g.grace_days, r.at as last_reminder_at
    from members m join member_state s on s.member_id = m.id join gyms g on g.id = m.gym_id
    left join lateral (select x.sent_at as at from messages x where x.member_id = m.id and x.status = 'opened' and x.template = any(${REMINDERS}) order by x.sent_at desc limit 1) r on true
    where m.gym_id = ${gymId} and m.id = any(${ids}) order by m.due_date, m.name`;
}
/** Works on any row that has the member's and gym's columns from the queries in this file. `extra` holds what a receipt fixed when it was made. */
const facts = (m: Record<string, any>, extra: Partial<Facts> = {}): Facts => ({
  name: m.name, gym: m.gym, date: m.dueDate, amount: Math.max(0, m.amount), raast: m.raastId, title: m.accountTitle, grace: m.graceDays, link: payLink(m.memberId ?? m.id), ...extra,
});

/** Message text in the member's language, from the gym's own wording if it has changed the standard one. */
export async function renderMessage(c: Where, memberId: string, key: TemplateKey, extra: Partial<Facts> = {}, langOverride?: Lang) {
  const [m] = await loadMembers(c, [memberId]);
  if (!m) return null;
  const lang = (langOverride ?? m.lang) as Lang;
  return { phone: m.phone as string | null, optIn: m.optIn as boolean, lang, name: m.name as string, body: compose((await gymWording(c))(key, lang), lang, facts(m, extra)) };
}

/* ---------- putting messages on the list ---------- */

/** Puts one message on the staff's "to send" list. Returns null when the member has no phone or hasn't agreed to messages. */
export async function prepareMessage(c: Actor, memberId: string, key: TemplateKey, o: { extra?: Partial<Facts>; dedupeKey?: string; automatic?: boolean; paymentId?: string } = {}): Promise<string | null> {
  if (isReminder(key)) return (await putReminders(c, [{ memberId, key }], !!o.automatic)).ids[0] ?? null;
  const r = await renderMessage(c, memberId, key, o.extra);
  if (!r?.phone || !r.optIn) return null;
  const [row] = await c.tx`insert into messages ${c.tx({
    ...delivery(), gymId: c.gymId, memberId, template: key, lang: r.lang, phone: r.phone, body: r.body, vars: c.tx.json((o.extra ?? {}) as any),
    dedupeKey: o.dedupeKey ?? null, paymentId: o.paymentId ?? null, automatic: !!o.automatic, createdBy: o.automatic ? "Nafaro" : c.actor, createdAt: now(),
  })} on conflict do nothing returning id`;
  return row?.id ?? null;
}

/** Called for every payment taken at the desk or from a screenshot. Reminders the payment settled leave the list in the same moment. */
export async function prepareReceipt(c: Actor, p: { memberId: string; amount: number; until: string; short: number; receiptNo: number; paymentId: string }) {
  await dropStale(c.tx, { gymId: c.gymId, memberId: p.memberId });
  return prepareMessage(c, p.memberId, p.short > 0 ? "partial" : "confirmed", {
    extra: { amount: p.amount, until: p.until, short: p.short, receipt: p.receiptNo }, dedupeKey: `receipt:${p.paymentId}`, paymentId: p.paymentId,
  });
}

/**
 * Adds reminders for these members, all in a few statements however many there are. The caller has checked who should get one.
 * An older unsent reminder makes way for the new one. The same reminder already waiting is left as it is.
 */
export async function putReminders(c: Actor, list: { memberId: string; key: TemplateKey }[], automatic: boolean): Promise<{ added: number; ids: string[] }> {
  const keys = new Map(list.map((x) => [x.memberId, x.key]));
  const members = (await loadMembers(c, [...keys.keys()])).filter((m) => m.phone && m.optIn);
  if (!members.length) return { added: 0, ids: [] };
  const wording = await gymWording(c);
  const rows = members.map((m) => {
    const key = keys.get(m.id)!;
    return { m, key, due: m.dueDate as string, dedupe: reminderKey(m.id, key, m.dueDate) };
  });
  const ids = rows.map((r) => r.m.id as string), wantKey = rows.map((r) => r.key as string), wantDue = rows.map((r) => r.due);
  await c.tx`update messages g set status = 'skipped', error = 'Replaced by a newer reminder', claimed_until = null
    from unnest(${ids}::uuid[], ${wantKey}::text[], ${wantDue}::date[]) as u(member_id, key, due)
    where g.gym_id = ${c.gymId} and g.member_id = u.member_id and g.status = 'todo' and g.template = any(${REMINDERS}) and (g.template, g.about_date) is distinct from (u.key, u.due)`;
  // A person may remind somebody again on purpose. The clock never does.
  const taken = automatic ? new Set<string>() : new Set((await c.tx`select dedupe_key from messages where gym_id = ${c.gymId} and dedupe_key = any(${rows.map((r) => r.dedupe)})`).map((r) => r.dedupeKey as string));
  const added = await c.tx`insert into messages ${c.tx(rows.map(({ m, key, due, dedupe }) => ({
    ...delivery(), gymId: c.gymId, memberId: m.id, template: key, lang: m.lang, phone: m.phone, body: compose(wording(key, m.lang), m.lang, facts(m)), aboutDate: due,
    dedupeKey: taken.has(dedupe) ? null : dedupe, automatic, createdBy: automatic ? "Nafaro" : c.actor, createdAt: now(),
  })))} on conflict do nothing returning id`;
  const waiting = await c.tx`select id from messages where gym_id = ${c.gymId} and member_id = any(${ids}) and status = 'todo' and template = any(${REMINDERS})`;
  return { added: added.length, ids: waiting.map((r) => r.id as string) };
}

/* ---------- reminders a person asks for ---------- */

async function chooseMembers(c: Where, memberIds: string[], template: TemplateKey | null) {
  const fit: { m: Record<string, any>; key: TemplateKey }[] = [], skipped: Preview["skipped"] = [];
  for (const m of await loadMembers(c, memberIds)) {
    const key = template ?? reminderFor(m.dueDate, m.today);
    const reason: SkipReason | null = m.status === "archived" ? "left" : !m.phone ? "no_phone" : !m.optIn ? "not_agreed" : m.status === "frozen" ? "frozen"
      : m.amount <= 0 ? "nothing_due" : !reminderFits(key, m.dueDate, m.today) ? "doesnt_fit" : null;
    if (reason) skipped.push({ memberId: m.id, name: m.name, reason }); else fit.push({ m, key });
  }
  return { fit, skipped };
}
export async function previewReminders(c: GymCtx, memberIds: string[], template: TemplateKey | null): Promise<Preview> {
  const { fit, skipped } = await chooseMembers(c, memberIds, template);
  const wording = await gymWording(c);
  return {
    skipped,
    items: fit.map(({ m, key }) => {
      const body = compose(wording(key, m.lang), m.lang, facts(m));
      return { memberId: m.id, name: m.name, template: key, lang: m.lang, body, url: waUrl(m.phone, body), rev: rev(m.phone, body), lastReminderAt: m.lastReminderAt };
    }),
  };
}
export async function addReminders(c: GymCtx, memberIds: string[], template: TemplateKey | null): Promise<RemindResult> {
  await dropStale(c.tx, { gymId: c.gymId });
  const { fit, skipped } = await chooseMembers(c, memberIds, template);
  const r = await putReminders(c, fit.map(({ m, key }) => ({ memberId: m.id, key })), false);
  if (r.added) await audit(c, "Added WhatsApp reminders to send", r.added === 1 ? fit[0].m.name : `${r.added} members`, "message");
  return { added: r.added, already: r.ids.length - r.added, skipped: skipped.length, ids: r.ids };
}
/** One member, one tap: WhatsApp has opened with the text of the preview, so record it as opened. */
export async function remindNow(c: GymCtx, memberId: string, template: TemplateKey, shown: string) {
  const { fit, skipped } = await chooseMembers(c, [memberId], template);
  if (!fit.length) throw new AppError("gone", `${skipped[0]?.name ?? "This member"} can't get this reminder any more. Don't press send.`, 409);
  const { ids } = await putReminders(c, [{ memberId, key: template }], false);
  if (!ids[0]) throw new AppError("busy", "Someone else is adding this reminder right now. Check the list on the WhatsApp page.", 409);
  return openMessage(c, ids[0], shown);
}

/* ---------- the "to send" list ---------- */

const TOO_OLD = `Not sent within ${DROP_AFTER_DAYS} days`, TOO_LATE = "The day for this reminder has passed";
/** Everything a waiting message depends on. `gone` says why it shouldn't be sent any more, or is null. */
const waiting = (tx: Tx) => tx`
  select g.id, g.member_id, g.gym_id, g.template, g.vars, g.about_date, g.automatic, g.created_by, g.created_at, g.claimed_by, g.claimed_name, g.claimed_until > app_now() as claimed,
    m.name, coalesce(m.phone, y.owner_phone) as phone, m.lang, m.due_date, s.price - m.credit as amount, y.name as gym, y.raast_id, y.account_title, y.grace_days,
    coalesce((select f.status = 'failed' from messages f where f.member_id = g.member_id and f.phone = m.phone and f.status in ('opened','failed') order by f.created_at desc limit 1), false) as bad_number,
    case g.template when 'confirmed' then 0 when 'partial' then 0 when 'overdue' then 1 when 'today' then 2 else 3 end as rank,
    case
      when g.created_at < app_now() - make_interval(days => ${DROP_AFTER_DAYS}) then ${TOO_OLD}
      when g.template = 'summary' then case when y.owner_phone is null then 'The owner has no phone number' end
      when s.status = 'archived' then 'Left the gym'
      when not m.opt_in then 'Doesn''t agree to messages'
      when m.phone is null then 'No phone number'
      when g.template in ('confirmed','partial') then case when p.status = 'reversed' then 'The payment was reversed' end
      when s.status = 'frozen' then 'Membership frozen'
      when g.automatic and s.status = 'lapsed' then 'Membership lapsed'
      when g.about_date <> m.due_date then 'Paid, or the due date changed'
      when s.price - m.credit <= 0 then 'Nothing to pay'
      when (g.template = 'today' and s.today <> g.about_date) or (g.template = 'before' and s.today > g.about_date) then ${TOO_LATE}
    end as gone
  from messages g join gyms y on y.id = g.gym_id
  left join members m on m.id = g.member_id left join member_state s on s.member_id = g.member_id left join payments p on p.id = g.payment_id
  where g.status = 'todo'`;
/** Receipts first, newest on top: that member is standing at the desk. Then the longest overdue. */
const inOrder = (tx: Tx) => tx`order by w.rank, case when w.rank = 0 then -extract(epoch from w.created_at) end, w.due_date, w.name, w.id`;

/**
 * Takes messages that no longer apply off the list: paid, frozen, left, reversed, or too old. Without a gym, for all gyms.
 * If the reason was about the member, the reminder may be prepared again should things turn back (a payment is reversed).
 */
export async function dropStale(tx: Tx, o: { gymId?: string; memberId?: string } = {}): Promise<number> {
  const r = await tx`update messages t set status = 'skipped', error = w.gone, claimed_until = null,
      dedupe_key = case when t.template = any(${REMINDERS}) and w.gone not in (${TOO_OLD}, ${TOO_LATE}) then null else t.dedupe_key end
    from (${waiting(tx)} ${o.gymId ? tx`and g.gym_id = ${o.gymId}` : tx``} ${o.memberId ? tx`and g.member_id = ${o.memberId}` : tx``}) w
    where t.id = w.id and w.gone is not null and t.status = 'todo'`;
  return r.count;
}

/** How many messages the WhatsApp page lists for this person. The owner's evening summary is one more, which only the owner sees. */
export async function countWaiting(tx: Tx, gymId: string): Promise<{ messages: number; summary: number }> {
  const [n] = await tx`select count(*) filter (where w.template <> 'summary')::int as messages, count(*) filter (where w.template = 'summary')::int as summary from (${waiting(tx)} and g.gym_id = ${gymId}) w where w.gone is null`;
  return n as unknown as { messages: number; summary: number };
}

/** Turns rows of `waiting` into what the screen shows, worded from the data as it is now. */
async function toItems(c: GymCtx, rows: Record<string, any>[]): Promise<SendItem[]> {
  if (!rows.length) return [];
  const wording = await gymWording(c);
  return Promise.all(rows.map(async (r) => {
    const body = r.template === "summary" ? await summaryText(c.tx, c.gymId, r.aboutDate) : compose(wording(r.template, r.lang), r.lang, facts(r, r.vars));
    return {
      id: r.id, memberId: r.memberId, memberName: r.name, template: r.template as AnyTemplate, lang: (r.lang ?? "en") as Lang, phone: r.phone, body, url: waUrl(r.phone, body), rev: rev(r.phone, body),
      automatic: r.automatic, createdBy: r.createdBy, createdAt: r.createdAt, takenBy: r.claimed && r.claimedBy !== c.session.id ? r.claimedName : null, badNumber: r.badNumber,
    };
  }));
}

export async function toSend(c: GymCtx): Promise<ToSend> {
  const rows = await c.tx`select * from (${waiting(c.tx)} and g.gym_id = ${c.gymId}) w where w.gone is null ${inOrder(c.tx)} limit 500`;
  const items = await toItems(c, rows as unknown as Record<string, any>[]);
  return { items: items.filter((i) => i.template !== "summary"), summary: items.find((i) => i.template === "summary") ?? null };
}
async function loadWaiting(c: GymCtx, id: string) {
  const [w] = await c.tx`${waiting(c.tx)} and g.gym_id = ${c.gymId} and g.id = ${id}`;
  return w as Record<string, any> | undefined;
}
const claimIt = (c: GymCtx, id: string) => c.tx`update messages set claimed_by = ${c.session.id}, claimed_name = ${c.actor}, claimed_until = app_now() + make_interval(mins => ${CLAIM_MINUTES}) where id = ${id}`;

/** Gives this person the next message and keeps it from colleagues for a few minutes. */
export async function nextToSend(c: GymCtx): Promise<NextResult> {
  await dropStale(c.tx, { gymId: c.gymId });
  // Free ones, or the one this person already had on screen. "skip locked": two people asking at once get different messages.
  const free = c.tx`(t.claimed_until is null or t.claimed_until <= app_now() or t.claimed_by = ${c.session.id})`;
  const [row] = await c.tx`select t.id from messages t join (${waiting(c.tx)} and g.gym_id = ${c.gymId} and g.template <> 'summary') w on w.id = t.id
    where t.status = 'todo' and ${free} ${inOrder(c.tx)} limit 1 for update of t skip locked`;
  const [{ left }] = await c.tx`select count(*)::int as left from messages t where t.gym_id = ${c.gymId} and t.status = 'todo' and t.template <> 'summary' and ${free}`;
  if (!row) return { item: null, left: 0 };
  await claimIt(c, row.id);
  const [item] = await toItems(c, [(await loadWaiting(c, row.id))!]);
  return { item, left };
}

async function lock(c: GymCtx, id: string) {
  const [g] = await c.tx`select g.id, g.status, g.template, g.claimed_by, g.claimed_name, g.claimed_until > app_now() as claimed, g.acted_name, g.acted_at > app_now() - interval '1 day' as recent, g.error,
      (select name from members m where m.id = g.member_id) as name
    from messages g where g.id = ${id} and g.gym_id = ${c.gymId} and g.direction = 'out' for update of g`;
  if (!g) throw notFound("Message");
  return { ...g, mine: g.claimedBy === c.session.id, who: g.name ?? "the owner", line: `${g.name ?? "Owner"} · ${messageLabel(g.template)}` } as Record<string, any>;
}
type Locked = Awaited<ReturnType<typeof lock>>;
/** A refusal that still keeps what this request changed (a thrown error would undo it). */
const refuse = (code: string, message: string, data?: unknown) => Response.json({ error: { code, message, data } }, { status: 409 });

/** Checks that this person may handle the waiting message now. Returns the reason if not. */
async function check(c: GymCtx, g: Locked): Promise<Response | null> {
  const gone = (why: string) => refuse("gone", `Don't send this one. ${g.name ? `${g.name}: ` : ""}${why.replace(/^./, (x) => x.toLowerCase())}.`);
  if (g.status !== "todo") return g.actedName ? refuse("done", `${g.actedName} already handled this one.`) : gone(g.error ?? "No longer needed");
  if (g.claimed && !g.mine) return refuse("taken", `${g.claimedName ?? "Someone"} is sending this one.`);
  const w = await loadWaiting(c, g.id);
  if (w?.gone) {
    await dropStale(c.tx, { gymId: c.gymId });
    return gone(w.gone);
  }
  return null;
}

/** Shows one chosen message and keeps it for this person. Also renews the hold while it stays on screen. */
export async function claimMessage(c: GymCtx, id: string): Promise<NextResult | Response> {
  const no = await check(c, await lock(c, id));
  if (no) return no;
  await claimIt(c, id);
  return { item: (await toItems(c, [(await loadWaiting(c, id))!]))[0], left: 1 };
}
export async function releaseMessage(c: GymCtx, id: string) {
  await c.tx`update messages set claimed_until = null where id = ${id} and gym_id = ${c.gymId} and status = 'todo' and claimed_by = ${c.session.id}`;
}

/**
 * WhatsApp was opened with this message. `shown` is the fingerprint of the text on the person's screen: if the fee, date,
 * number or wording changed since, they are told not to press send.
 */
export async function openMessage(c: GymCtx, id: string, shown: string): Promise<{ id: string } | Response> {
  const g = await lock(c, id);
  if (g.status === "opened" && g.mine) return { id }; // the answer to the first try got lost
  const no = await check(c, g);
  if (no) return no;
  const [item] = await toItems(c, [(await loadWaiting(c, id))!]);
  if (item.rev !== shown) {
    await claimIt(c, id);
    return refuse("changed", `Don't press send yet. The message for ${g.who} changed a moment ago. Open the new one.`, item);
  }
  await c.tx`update messages set status = 'opened', body = ${item.body}, phone = ${item.phone}, lang = ${item.lang}, error = null, sent_at = app_now(),
    acted_name = ${c.actor}, acted_at = app_now(), claimed_by = ${c.session.id}, claimed_until = null where id = ${id}`;
  await audit(c, "Opened a WhatsApp message", g.line, "message", id);
  return { id };
}
export async function skipMessage(c: GymCtx, id: string): Promise<{ id: string } | Response> {
  const g = await lock(c, id);
  if (g.status === "skipped" && g.mine) return { id };
  if (g.status !== "todo" || (g.claimed && !g.mine)) return (await check(c, g))!;
  await c.tx`update messages set status = 'skipped', error = null, acted_name = ${c.actor}, acted_at = app_now(), claimed_by = ${c.session.id}, claimed_until = null where id = ${id}`;
  await audit(c, "Skipped a WhatsApp message", g.line, "message", id);
  return { id };
}
/** People find out that a number isn't on WhatsApp after opening it, so this works on opened messages too. */
export async function markNotOnWhatsApp(c: GymCtx, id: string): Promise<{ id: string } | Response> {
  const g = await lock(c, id);
  if (g.status === "failed") return { id };
  if (g.status !== "opened" && (g.status !== "todo" || (g.claimed && !g.mine))) return (await check(c, g))!;
  await c.tx`update messages set status = 'failed', error = ${NOT_ON_WHATSAPP}, sent_at = null, acted_name = ${c.actor}, acted_at = app_now(), claimed_by = ${c.session.id}, claimed_until = null where id = ${id}`;
  await audit(c, "Marked a number as not on WhatsApp", g.line, "message", id);
  return { id };
}
/** Puts a message back on the list, within a day of somebody opening, skipping or marking it. */
export async function undoMessage(c: GymCtx, id: string): Promise<{ id: string }> {
  const g = await lock(c, id);
  if (g.status === "todo") return { id };
  if (!g.actedName || !g.recent || !["opened", "skipped", "failed"].includes(g.status)) throw new AppError("too_late", "This message can't go back on the list.", 409);
  await c.tx`update messages set status = 'todo', error = null, sent_at = null, acted_name = null, acted_at = null, claimed_by = null, claimed_until = null where id = ${id}`
    .catch((e) => { throw e.code === "23505" ? new AppError("newer", `A newer reminder for ${g.who} is already on the list.`, 409) : e; });
  const w = await loadWaiting(c, id);
  if (w?.gone) throw new AppError("gone", `This message can't go back on the list: ${w.gone.toLowerCase()}.`, 409);
  await audit(c, "Put a WhatsApp message back on the list", g.line, "message", id);
  return { id };
}

/* ---------- history and numbers ---------- */

export async function history(c: GymCtx, f: { status?: "opened" | "skipped" | "failed"; template?: AnyTemplate; q?: string; before?: string }): Promise<History> {
  const size = 40;
  const rows = await c.tx`
    select g.id, g.member_id, m.name as member_name, g.template, g.lang, g.phone, g.body, g.status, g.error, g.automatic, g.created_by, g.created_at, g.sent_at, g.acted_name, g.acted_at
    from messages g left join members m on m.id = g.member_id
    where g.gym_id = ${c.gymId} and g.direction = 'out' and ${f.status ? c.tx`g.status = ${f.status}` : c.tx`g.status <> 'todo'`}
      ${f.template ? c.tx`and g.template = ${f.template}` : c.tx``}
      ${f.q ? c.tx`and (strpos(lower(m.name), lower(${f.q})) > 0 or strpos(g.phone, ${f.q.replace(/\D/g, "").replace(/^0/, "") || "none"}) > 0)` : c.tx``}
      ${f.before ? c.tx`and (g.created_at, g.id) < (select x.created_at, x.id from messages x where x.id = ${f.before})` : c.tx``}
    order by g.created_at desc, g.id desc limit ${size + 1}`;
  return { items: rows.slice(0, size) as unknown as HistoryItem[], next: rows.length > size ? rows[size - 1].id : null };
}
export async function counts(c: GymCtx): Promise<Counts> {
  const [n] = await c.tx`
    select count(*) filter (where g.status = 'opened' and (g.sent_at at time zone ${c.timezone})::date = ${c.today}::date)::int as opened_today,
      count(*) filter (where g.status = 'opened')::int as opened_month, count(*) filter (where g.status = 'failed')::int as failed_month
    from messages g where g.gym_id = ${c.gymId} and g.template <> 'summary' and g.acted_at >= (date_trunc('month', ${c.today}::date::timestamp) at time zone ${c.timezone})`;
  return { ...n, toSend: (await countWaiting(c.tx, c.gymId)).messages } as unknown as Counts;
}
/** Who can get messages, and who hasn't agreed to them. */
export async function reach(c: GymCtx): Promise<Reach> {
  const rows = await c.tx`select id, name, phone, opt_in from members where gym_id = ${c.gymId} and archived_at is null and (phone is null or not opt_in) order by name`;
  const [{ agreed }] = await c.tx`select count(*)::int as agreed from members where gym_id = ${c.gymId} and archived_at is null and opt_in and phone is not null`;
  return { agreed, notAgreed: rows.filter((r) => r.phone).map(({ id, name, phone }) => ({ id, name, phone })), noPhone: rows.filter((r) => !r.phone).map(({ id, name }) => ({ id, name })) };
}
