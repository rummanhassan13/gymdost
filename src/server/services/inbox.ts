import "server-only";
import { diffDays, todayIn } from "@/lib/dates";
import { normalisePhone } from "@/lib/format";
import { FLAG_TEXT, type FeePage, type InboxFlag, type InboxItem, type InboxList, type InboxMember, type InboxMethod } from "@/lib/inbox";
import { normaliseRef } from "@/lib/renewal";
import { audit } from "../audit";
import { now } from "../clock";
import { readIdCode, sha256 } from "../crypto";
import { withSystem, type Tx } from "../db";
import { AppError, logError, notFound } from "../errors";
import { readReceipt } from "../receipts";
import { matchMember, nameScore, paidToGym, type Candidate } from "../receipts/match";
import { cleanText, cleanTxn } from "../receipts/parse";
import { fileBytes, readFile, saveFile } from "./files";
import type { Actor } from "./members";
import { recordPayment, type PaymentResult } from "./payments";

const MAX_ATTEMPTS = 3;
const STUCK = "3 minutes";
const MAX_WAITING_PER_MEMBER = 5;
const OLD_DAYS = 3;

/* ---------- a picture arrives ---------- */
export interface Incoming {
  gymId: string;
  via: InboxItem["via"];
  bytes: Uint8Array;
  mime?: string;
  /** Known when it came through the member's own link. */
  memberId?: string | null;
  fromPhone?: string | null;
  fromName?: string;
  note?: string;
}
/** The one way into the inbox, whatever the source: the member's link, the desk, and WhatsApp once that is connected. */
export async function addInboxItem(tx: Tx, i: Incoming): Promise<{ id: string; repeat: boolean }> {
  const file = await saveFile(tx, i.gymId, { bytes: i.bytes, mime: i.mime, kind: "receipt" });
  if (i.memberId && i.via === "link") {
    // The same picture tapped twice by the same member is one item, not two.
    const [same] = await tx`select id from inbox_items where gym_id = ${i.gymId} and member_id = ${i.memberId} and file_id = ${file.id} and status = 'pending' limit 1`;
    if (same) return { id: same.id, repeat: true };
  }
  const [row] = await tx`insert into inbox_items ${tx({
    gymId: i.gymId, fileId: file.id, via: i.via, fromPhone: i.fromPhone ?? null, fromName: cleanText(i.fromName, 120) ?? "", note: cleanText(i.note, 300) ?? "",
    memberId: i.memberId ?? null, matchReason: i.memberId && i.via === "link" ? "Sent from this member's own payment link." : null,
    receivedAt: now().toISOString(), nextReadAt: now().toISOString(),
  })} returning id`;
  return { id: row.id, repeat: false };
}

/* ---------- reading ---------- */
type Claimed = { id: string; gymId: string; fileId: string; memberId: string | null; fromPhone: string | null; readAttempts: number; readStartedAt: string; timezone: string };

/** Takes waiting pictures, and ones whose reader died half way. Two readers never get the same one. */
async function claim(only?: string, limit = 1): Promise<Claimed[]> {
  return withSystem(async (tx) => {
    await tx`update inbox_items set read_status = 'failed', read_error = coalesce(read_error, 'The reader stopped three times'), read_started_at = null
      where status = 'pending' and read_status = 'reading' and read_attempts >= ${MAX_ATTEMPTS} and read_started_at < app_now() - ${STUCK}::interval`;
    return (await tx`
      update inbox_items i set read_status = 'reading', read_attempts = i.read_attempts + 1, read_started_at = app_now()
      from gyms g where g.id = i.gym_id and i.id in (
        select id from inbox_items where status = 'pending' and file_id is not null
          and ((read_status = 'waiting' and next_read_at <= app_now()) or (read_status = 'reading' and read_started_at < app_now() - ${STUCK}::interval))
          ${only ? tx`and id = ${only}` : tx``}
        order by received_at limit ${limit} for update skip locked)
      returning i.id, i.gym_id, i.file_id, i.member_id, i.from_phone, i.read_attempts, i.read_started_at, g.timezone`) as unknown as Claimed[];
  });
}

async function readOne(i: Claimed): Promise<"read" | "retry" | "failed"> {
  // Only the reader that holds the claim may write, and only while nobody has typed the values in the meantime.
  const mine = (tx: Tx) => tx`id = ${i.id} and gym_id = ${i.gymId} and status = 'pending' and read_status = 'reading' and read_attempts = ${i.readAttempts}`;
  try {
    const file = await withSystem((tx) => readFile(tx, i.gymId, i.fileId));
    const bytes = file && (await fileBytes(file));
    if (!bytes) throw new Error("The stored picture is missing");
    const { by, values: v } = await readReceipt(bytes, { gymId: i.gymId, today: todayIn(i.timezone, now()), timezone: i.timezone });
    const found = !!(v.amount || v.txnId);
    await withSystem(async (tx) => {
      let memberId: string | null = null, reason: string | null = null;
      if (!i.memberId) {
        const m = matchMember({ senderName: v.senderName, phones: [i.fromPhone, normalisePhone(v.senderPhone ?? "")], amount: v.amount }, await candidates(tx, i.gymId));
        memberId = m.memberId; reason = m.reason;
      }
      await tx`update inbox_items set read_status = ${found ? "done" : "failed"}, read_by = ${by}, read_error = ${found ? null : "No amount or transaction ID found"}, read_started_at = null,
          kind = ${v.method}, amount = ${v.amount}, paid_on = ${v.paidOn}, txn_id = ${v.txnId}, txn_norm = ${normaliseRef(v.txnId)}, sender_name = ${v.senderName},
          sender_phone = ${normalisePhone(v.senderPhone ?? "")}, to_account = ${v.toAccount}, receipt_failed = ${v.failed}, confidence = ${v.confidence},
          match_reason = case when member_id is null then ${reason} else match_reason end, member_id = coalesce(member_id, ${memberId})
        where ${mine(tx)}`;
    });
    return found ? "read" : "failed";
  } catch (e) {
    const message = String((e as Error).message).slice(0, 300);
    console.error("[inbox read]", i.id, message);
    const last = i.readAttempts >= MAX_ATTEMPTS;
    await withSystem((tx) => tx`update inbox_items set read_status = ${last ? "failed" : "waiting"}, read_error = ${message}, read_started_at = null,
      next_read_at = app_now() + make_interval(mins => ${i.readAttempts}) where ${mine(tx)}`);
    return last ? "failed" : "retry";
  }
}
/** Reads one picture now, if nobody else is. Called straight after an upload; the job picks up whatever this misses. */
export async function readNow(id: string) {
  try { for (const i of await claim(id)) await readOne(i); } catch (e) { logError("[inbox read]", e); }
}
export async function readWaiting(budgetMs = 40_000) {
  const out = { read: 0, retry: 0, failed: 0 };
  const end = Date.now() + budgetMs;
  while (Date.now() < end) {
    const [i] = await claim();
    if (!i) break;
    out[await readOne(i)]++;
  }
  return out;
}

const candidates = async (tx: Tx, gymId: string) => (await tx`
  select m.id, m.name, m.phone, s.status, greatest(0, s.price - m.credit) as due from members m join member_state s on s.member_id = m.id
  where m.gym_id = ${gymId} and m.archived_at is null`) as unknown as Candidate[];

/* ---------- looking at the inbox ---------- */
type Row = Record<string, any>;
const rows = (tx: Tx, gymId: string, where: ReturnType<Tx>, tail: ReturnType<Tx>) => tx`
  select i.*, g.raast_id, g.account_title, g.name as gym_name, g.timezone,
    case when m.id is null then null else jsonb_build_object('id', m.id, 'name', m.name, 'code', m.code, 'planName', pl.name, 'months', pl.months, 'price', s.price, 'credit', m.credit,
      'due', greatest(0, s.price - m.credit), 'dueDate', m.due_date, 'anchorDay', m.anchor_day, 'status', s.status, 'lang', m.lang, 'optIn', m.opt_in, 'archived', m.archived_at is not null) end as member,
    case when p.id is null then null else jsonb_build_object('receiptNo', p.receipt_no, 'amount', p.amount, 'reversed', p.status = 'reversed') end as payment,
    used.who as used_for, used.status as used_status, d.same_id, d.same_image
  from inbox_items i join gyms g on g.id = i.gym_id
  left join members m on m.id = i.member_id left join plans pl on pl.id = m.plan_id left join member_state s on s.member_id = m.id
  left join payments p on p.id = i.payment_id
  left join lateral (select u.status, um.name || ', receipt ' || u.receipt_no as who from payments u join members um on um.id = u.member_id
    where i.status = 'pending' and u.gym_id = i.gym_id and u.ref_norm is not null and u.ref_norm = i.txn_norm order by u.status = 'confirmed' desc, u.recorded_at desc limit 1) used on true
  left join lateral (select coalesce(bool_or(o.txn_norm = i.txn_norm), false) as same_id, coalesce(bool_or(o.file_id = i.file_id), false) as same_image from inbox_items o
    where i.status = 'pending' and o.gym_id = i.gym_id and o.id <> i.id and (o.txn_norm = i.txn_norm or o.file_id = i.file_id)) d on true
  where i.gym_id = ${gymId} and ${where} ${tail}`;

/** Worked out each time an open item is looked at, because payments, fees and other screenshots change around it. */
function flagsOf(r: Row): InboxFlag[] {
  if (r.status !== "pending") return r.flags;
  const f: InboxFlag[] = [];
  const member = r.member as InboxMember | null;
  if (r.usedStatus === "confirmed") f.push("used");
  else if (r.usedStatus === "reversed") f.push("used_reversed");
  if (r.nearWho && !r.usedStatus) f.push("similar_id");
  if (r.sameId && r.usedStatus !== "confirmed") f.push("sent_before");
  if (r.sameImage) f.push("same_image");
  if (r.receiptFailed) f.push("failed");
  if (paidToGym(r.toAccount, { raastId: r.raastId, accountTitle: r.accountTitle, name: r.gymName }) === false) f.push("wrong_account");
  if (member && r.amount !== null && r.amount !== member.due) f.push(r.amount < member.due ? "short" : "more");
  if (r.paidOn) {
    if (Date.parse(r.paidOn) > Date.parse(r.receivedAt) + 15 * 60_000 && diffDays(todayIn(r.timezone, new Date(r.paidOn)), todayIn(r.timezone, new Date(r.receivedAt))) > 0) f.push("future");
    else if (diffDays(todayIn(r.timezone, new Date(r.receivedAt)), todayIn(r.timezone, new Date(r.paidOn))) > OLD_DAYS) f.push("old");
  }
  if (member && r.senderName && nameScore(r.senderName, member.name) < 0.72) f.push("other_sender");
  const finished = ["done", "failed"].includes(r.readStatus);
  if (!member && finished) f.push("unknown_sender");
  if (finished && (r.amount === null || !r.txnNorm) && !r.edited) f.push("unreadable");
  return f;
}
function suggest(r: Row, people: Candidate[]) {
  const m = matchMember({ senderName: r.senderName, phones: [r.fromPhone, r.senderPhone], amount: r.amount }, people);
  const sure = people.find((p) => p.id === m.memberId); // someone added since the picture was read
  return sure ? [{ id: sure.id, name: sure.name, due: sure.due, reason: m.reason! }] : m.suggestions;
}
async function shape(tx: Tx, gymId: string, list: Row[]): Promise<InboxItem[]> {
  await addLookalikes(tx, gymId, list);
  const unmatched = (r: Row) => !r.member && r.status === "pending";
  const people = list.some(unmatched) ? await candidates(tx, gymId) : [];
  return list.map((r) => ({
    id: r.id, fileId: r.fileId, via: r.via, fromName: r.fromName, fromPhone: r.fromPhone, note: r.note, receivedAt: r.receivedAt, readStatus: r.readStatus, readBy: r.readBy,
    method: r.kind, amount: r.amount, paidOn: r.paidOn, txnId: r.txnId, senderName: r.senderName, toAccount: r.toAccount, confidence: r.confidence, edited: r.edited,
    member: r.member, matchReason: r.matchReason, flags: flagsOf(r), usedFor: r.usedFor ?? r.nearWho ?? null, suggestions: unmatched(r) ? suggest(r, people) : [],
    status: r.status, payment: r.payment, rejectReason: r.rejectReason, resolvedName: r.resolvedName, resolvedAt: r.resolvedAt,
  }));
}

/**
 * Finds confirmed payments whose ID differs only by letters that a reader, or a cheat, swaps for digits: O and 0, I and 1.
 * One pass over the gym's payments, however many screenshots are open.
 */
async function addLookalikes(tx: Tx, gymId: string, list: Row[]) {
  const fold = (id: string) => id.replace(/[OILSBZG]/g, (c) => "0115826"["OILSBZG".indexOf(c)]);
  const open = list.filter((r) => r.status === "pending" && (r.txnNorm?.length ?? 0) >= 8);
  if (!open.length) return;
  const near = await tx`select p.ref, p.ref_norm, p.receipt_no, m.name from payments p join members m on m.id = p.member_id
    where p.gym_id = ${gymId} and p.status = 'confirmed' and translate(p.ref_norm, 'OILSBZG', '0115826') = any(${open.map((r) => fold(r.txnNorm))})`;
  for (const r of open) {
    const n = near.find((x) => x.refNorm !== r.txnNorm && fold(x.refNorm) === fold(r.txnNorm));
    if (n) r.nearWho = `${n.name}, receipt ${n.receiptNo} (${n.ref})`;
  }
}

const PAGE = 40;
export async function listInbox(tx: Tx, gymId: string, o: { done: boolean; before?: string }): Promise<InboxList> {
  const list = o.done
    ? await rows(tx, gymId, tx`i.status <> 'pending' and ${o.before ? tx`i.resolved_at < ${o.before}` : tx`true`}`, tx`order by i.resolved_at desc limit ${PAGE + 1}`)
    : await rows(tx, gymId, tx`i.status = 'pending'`, tx`order by i.received_at desc limit 200`);
  const [{ n }] = await tx`select count(*)::int as n from inbox_items where gym_id = ${gymId} and status = 'pending'`;
  const more = o.done && list.length > PAGE;
  const items = await shape(tx, gymId, more ? list.slice(0, PAGE) : [...list]);
  return { items, pending: n, next: more ? items.at(-1)!.resolvedAt : null };
}
export async function getInboxItem(tx: Tx, gymId: string, id: string): Promise<InboxItem> {
  const list = await rows(tx, gymId, tx`i.id = ${id}`, tx``);
  if (!list.length) throw notFound("Screenshot");
  return (await shape(tx, gymId, [...list]))[0];
}

/* ---------- what staff do ---------- */
export interface Values { memberId?: string; amount?: number | null; method?: InboxMethod | null; txnId?: string | null; paidOn?: string | null }

async function lockItem(c: Actor, id: string) {
  const [i] = await c.tx`select * from inbox_items where id = ${id} and gym_id = ${c.gymId} for update`;
  if (!i) throw notFound("Screenshot");
  return i;
}
const open = (i: Row) => {
  if (i.status === "confirmed") throw new AppError("already_done", `${i.resolvedName ?? "Someone"} already confirmed this screenshot.`, 409);
  if (i.status === "rejected") throw new AppError("already_done", `${i.resolvedName ?? "Someone"} already rejected this screenshot.`, 409);
};

/** Saves corrections. Typed values win over anything the reader finds later. */
async function applyValues(c: Actor, i: Row, v: Values) {
  const set: Row = {};
  if (v.memberId && v.memberId !== i.memberId) {
    const [m] = await c.tx`select name, archived_at from members where id = ${v.memberId} and gym_id = ${c.gymId}`;
    if (!m) throw notFound("Member");
    if (m.archivedAt) throw new AppError("archived", `${m.name} has left the gym. Bring them back before taking a payment.`);
    set.memberId = v.memberId; set.matchReason = `Picked by ${c.actor}.`;
  }
  const typed: Row = {};
  if (v.amount !== undefined && v.amount !== i.amount) typed.amount = v.amount;
  if (v.method !== undefined && v.method !== i.kind) typed.kind = v.method;
  if (v.txnId !== undefined && normaliseRef(v.txnId) !== i.txnNorm) {
    if (v.txnId?.trim() && !cleanTxn(v.txnId)) throw new AppError("bad_ref", "That doesn't look like a transaction ID. Copy it from the picture.");
    typed.txnId = v.txnId?.trim() || null; typed.txnNorm = normaliseRef(v.txnId);
  }
  if (v.paidOn !== undefined && (v.paidOn === null ? i.paidOn !== null : !i.paidOn || Math.abs(Date.parse(v.paidOn) - Date.parse(i.paidOn)) >= 60_000)) typed.paidOn = v.paidOn;
  if (Object.keys(typed).length) Object.assign(set, typed, { edited: true, readBy: "hand", readStatus: "done", readError: null, readStartedAt: null });
  if (Object.keys(set).length) await c.tx`update inbox_items set ${c.tx(set)} where id = ${i.id}`;
}
export async function updateInboxItem(c: Actor, id: string, v: Values): Promise<InboxItem> {
  const i = await lockItem(c, id);
  open(i);
  await applyValues(c, i, v);
  return getInboxItem(c.tx, c.gymId, id);
}

export interface Confirm extends Required<Pick<Values, "memberId">> { amount: number; method: InboxMethod; txnId: string; paidOn?: string | null; acceptShort?: boolean; acceptReason?: string; seen: string[] }
/** Records the payment and closes the item together, or does neither. The row lock makes a second confirm wait, then stop. */
export async function confirmInboxItem(c: Actor, id: string, v: Confirm): Promise<PaymentResult> {
  const i = await lockItem(c, id);
  open(i);
  if (v.paidOn && Date.parse(v.paidOn) > now().getTime() + 15 * 60_000) throw new AppError("future", "The payment date is in the future. Correct it first.");
  await applyValues(c, i, v);
  const item = await getInboxItem(c.tx, c.gymId, id);
  // Anything new since the person looked is shown to them before money is recorded. recordPayment itself refuses a used ID.
  const unseen = item.flags.filter((f) => !v.seen.includes(f) && !["used", "short", "more"].includes(f));
  if (unseen.length) throw new AppError("new_warning", `Check this first: ${FLAG_TEXT[unseen[0]].title.toLowerCase()}. ${FLAG_TEXT[unseen[0]].body}`, 409, { flags: item.flags });
  const paid = await recordPayment(c, {
    memberId: v.memberId, amount: v.amount, method: v.method, ref: v.txnId, paidAt: v.paidOn ?? item.paidOn ?? undefined, source: "inbox", acceptShort: v.acceptShort, acceptReason: v.acceptReason,
  });
  await c.tx`update inbox_items set status = 'confirmed', payment_id = ${paid.paymentId}, flags = ${item.flags}, reject_reason = null, resolved_by = ${c.userId}, resolved_name = ${c.actor}, resolved_at = app_now() where id = ${id}`;
  return paid;
}
export async function rejectInboxItem(c: Actor, id: string, reason: string) {
  const i = await lockItem(c, id);
  open(i);
  const item = await getInboxItem(c.tx, c.gymId, id);
  await c.tx`update inbox_items set status = 'rejected', reject_reason = ${reason}, flags = ${item.flags}, resolved_by = ${c.userId}, resolved_name = ${c.actor}, resolved_at = app_now() where id = ${id}`;
  await audit(c, "Rejected a screenshot", `${item.member?.name ?? (item.fromName || "Unknown sender")}${item.amount ? ` · PKR ${item.amount.toLocaleString("en-PK")}` : ""} · ${reason}`, "inbox", id);
}
/** Puts back a screenshot that was rejected by mistake, or whose payment the owner reversed. */
export async function reopenInboxItem(c: Actor, id: string) {
  const i = await lockItem(c, id);
  if (i.status === "pending") return;
  if (i.status === "confirmed") {
    const [p] = await c.tx`select status from payments where id = ${i.paymentId}`;
    if (p?.status !== "reversed") throw new AppError("confirmed", "This payment is in the record. Only the owner can reverse it, under Payments.");
  }
  await c.tx`update inbox_items set status = 'pending', payment_id = null, reject_reason = null, flags = '{}', resolved_by = null, resolved_name = null, resolved_at = null where id = ${id}`;
  await audit(c, "Put a screenshot back in the inbox", i.txnId ?? "", "inbox", id);
}

/* ---------- the member's own page ---------- */
async function linkMember(tx: Tx, code: string) {
  const id = code.length <= 60 ? readIdCode(code, "pay") : null;
  if (!id) return null;
  const [m] = await tx`
    select m.id, m.gym_id, m.name, m.phone, m.lang, m.due_date, s.status, s.today, greatest(0, s.price - m.credit) as due, g.name as gym, g.raast_id, g.account_title,
      not g.suspended and coalesce(b.status not in ('suspended','cancelled'), true) as open
    from members m join member_state s on s.member_id = m.id join gyms g on g.id = m.gym_id left join subscriptions b on b.gym_id = g.id
    where m.id = ${id} and m.archived_at is null`;
  return m ?? null;
}
/** What the page may show: the gym, a first name, the fee, and how earlier uploads went. Null for unknown codes and people who left. */
export function feePage(code: string): Promise<FeePage | null> {
  return withSystem(async (tx) => {
    const m = await linkMember(tx, code);
    if (!m) return null;
    const sent = await tx`select i.received_at as at, i.status, i.reject_reason, p.status = 'reversed' as reversed from inbox_items i left join payments p on p.id = i.payment_id
      where i.gym_id = ${m.gymId} and i.member_id = ${m.id} and i.via in ('link','whatsapp') order by i.received_at desc limit 5`;
    const days = diffDays(m.dueDate, m.today);
    return {
      gym: m.gym, firstName: m.name.trim().split(/\s+/)[0], lang: m.lang, due: m.due, dueDate: m.dueDate, state: days < 0 ? "late" : days === 0 ? "today" : days <= 7 ? "soon" : "paid",
      raastId: m.raastId, accountTitle: m.accountTitle, open: m.open,
      sent: sent.map((s) => ({ at: s.at, status: s.status === "pending" ? "received" : s.reversed ? "cancelled" : s.status, reason: s.status === "rejected" ? s.rejectReason : null })),
    } as FeePage;
  });
}
export async function uploadFromLink(code: string, bytes: Uint8Array): Promise<{ id: string; repeat: boolean }> {
  return withSystem(async (tx) => {
    const m = await linkMember(tx, code);
    if (!m) throw new AppError("bad_link", "This link doesn't work any more. Ask the gym for a new one.", 404);
    if (!m.open) throw new AppError("closed", "The gym can't take screenshots here right now. Please show it at the desk.", 403);
    await tx`select pg_advisory_xact_lock(hashtext(${"inbox-link:" + m.id}))`; // so ten uploads at once can't slip past the limit
    const [{ n }] = await tx`select count(*)::int as n from inbox_items where gym_id = ${m.gymId} and member_id = ${m.id} and via = 'link' and status = 'pending'`;
    if (n >= MAX_WAITING_PER_MEMBER) {
      // Said before anything is stored, or refused pictures would fill the storage. The same picture sent again is still fine.
      const [same] = await tx`select 1 from inbox_items i join files f on f.id = i.file_id
        where i.gym_id = ${m.gymId} and i.member_id = ${m.id} and i.via = 'link' and i.status = 'pending' and f.sha256 = ${sha256(bytes)} limit 1`;
      if (!same) throw new AppError("too_many_waiting", "The gym is still checking the pictures you sent. Please wait for them.", 429);
    }
    return addInboxItem(tx, { gymId: m.gymId, via: "link", bytes, memberId: m.id, fromName: m.name, fromPhone: m.phone });
  });
}
