"use client";
import { Ban, CalendarPlus, Clock, DoorOpen, Fingerprint, MessageCircle, Pencil, Snowflake, Undo2, UserMinus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { act, api, useApi } from "@/lib/api";
import { by, displayPhone, fmtDate, fmtDateTime, fmtLongDate, pkr, relDay, timeAgo } from "@/lib/format";
import { comingLess, everyMonths, feeDue, matchesMember, messageText, nDays, requestTitle } from "@/lib/members";
import { LANG_LABEL } from "@/lib/templates";
import { type Approval, type Member, type Message, METHOD_LABEL, type Payment, type Staff } from "@/lib/types";
import { MemberActionModal, type ActionKind } from "./member-actions";
import { MemberFormModal } from "./member-form";
import { ReminderModal } from "./messages";
import { RecordPaymentModal, ReversePaymentModal } from "./payments";
import { useCan, useCanWrite, useMe, useToday } from "./session";
import { Avatar, Button, cx, Drawer, Empty, Field, inputCls, Pill, StatusBadge } from "./ui";

/** One line for a member: picture, name, phone and number, status. */
export function MemberLine({ member: m }: { member: Member }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={m.name} size={32} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate font-medium">{m.name}</span>
        <span className="block truncate text-xs text-ink-3">{m.phone === undefined ? "" : `${displayPhone(m.phone)} · `}Number {m.code}</span>
      </span>
      <StatusBadge status={m.status} />
    </span>
  );
}

/** Finds a current member by name, phone or number. */
export function MemberPicker({ onPick, autoFocus }: { onPick: (m: Member) => void; autoFocus?: boolean }) {
  const { data, error } = useApi<Member[]>("/api/members");
  const [q, setQ] = useState("");
  const found = q.trim().length < 2 ? [] : (data ?? []).filter((m) => m.status !== "archived" && matchesMember(m, q));
  return (
    <div>
      <Field label="Member" hint="Search by name, phone or number">
        <input className={inputCls} value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Ali or 0300…" autoComplete="off"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found.length === 1) onPick(found[0]); } }} />
      </Field>
      {error && !data && <p className="mt-2 text-sm text-overdue">{error.message}</p>}
      {q.trim().length >= 2 && data && !found.length && <p className="mt-2 text-sm text-ink-3">Nobody matches.</p>}
      {found.length > 0 && (
        <div className="mt-2 divide-y divide-line rounded-[10px] border border-line">
          {found.slice(0, 6).map((m) => <button key={m.id} type="button" onClick={() => onPick(m)} className="block w-full px-3 py-2 text-sm hover:bg-chalk"><MemberLine member={m} /></button>)}
          {found.length > 6 && <p className="px-3 py-2 text-xs text-ink-3">{found.length - 6} more. Type more of the name.</p>}
        </div>
      )}
    </div>
  );
}

interface Checkin { id: string; at: string; method: string; result: "allowed" | "blocked" | "unknown"; reason: string | null }
interface MemberEvent { id: string; kind: string; days: number | null; detail: string; actor: string; at: string }
export interface MemberDetail { member: Member; payments: Payment[]; messages: Message[]; checkins: Checkin[]; events: MemberEvent[]; requests: Approval[] }

const BY: Record<string, string> = { fingerprint: "by fingerprint", face: "by face", card: "by card", pin: "with a PIN", qr: "by QR code", desk: "at the desk" };
const eventText = (e: MemberEvent) => {
  const days = nDays(e.days ?? 0);
  const what = { joined: "Joined", freeze: `Frozen for ${days}`, unfreeze: `Freeze ended early, ${days} not used`, extend: `Extended by ${days}`, override: "Let in for 24 hours", plan: "Plan changed", archive: "Left the gym", restore: "Came back", import: "Imported" }[e.kind] ?? e.kind;
  return `${what}${e.detail ? `: ${e.detail}` : ""} · ${e.actor}`;
};

type Open = { is: "pay" } | { is: "remind" } | { is: "edit" } | { is: "action"; kind: ActionKind } | { is: "reverse"; payment: Payment } | null;

/** Everything about one member, with what the signed-in person may do. */
export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  const { data, error } = useApi<MemberDetail>(memberId ? `/api/members/${memberId}` : null);
  const [open, setOpen] = useState<Open>(null);
  if (!memberId) return null;
  const close = () => setOpen(null);
  // While the next member loads, the previous answer is still around: never show or act on the wrong person.
  const d = data?.member.id === memberId ? data : null;
  const m = d?.member;
  return (
    <>
      <Drawer open onClose={() => { if (!open) onClose(); }} title={
        m ? (
          <div className="flex items-center gap-3">
            <Avatar name={m.name} size={40} />
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold">{m.name}</p>
              <p className="text-xs text-ink-3">Number {m.code}{m.phone !== undefined && ` · ${displayPhone(m.phone)}`}</p>
            </div>
          </div>
        ) : <p className="text-[17px] font-semibold">Member</p>
      }>
        {d ? <Detail d={d} setOpen={setOpen} /> : error ? <Empty title="This member couldn't be opened" body={error.message} /> : <p className="p-8 text-center text-sm text-ink-3">Loading…</p>}
      </Drawer>
      {m && open?.is === "pay" && <RecordPaymentModal open onClose={close} memberId={m.id} />}
      {m && open?.is === "remind" && <ReminderModal open onClose={close} memberIds={[m.id]} />}
      {m && open?.is === "edit" && <MemberFormModal member={m} onClose={close} />}
      {m && open?.is === "action" && <MemberActionModal member={m} kind={open.kind} onClose={close} />}
      {open?.is === "reverse" && <ReversePaymentModal payment={open.payment} onClose={close} />}
    </>
  );
}

const Box = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="rounded-[14px] border border-line bg-paper">
    <div className="flex items-center justify-between border-b border-line px-4 py-3"><h3 className="text-[15px] font-semibold">{title}</h3>{action}</div>
    {children}
  </section>
);
const Fact = ({ label, children }: { label: string; children: ReactNode }) => <div><dt className="text-xs text-ink-3">{label}</dt><dd>{children}</dd></div>;

function Detail({ d, setOpen }: { d: MemberDetail; setOpen: (o: Open) => void }) {
  const m = d.member;
  const trainerView = useMe().role === "trainer";
  const today = useToday();
  const boss = useCan("override"), desk = useCan("members"), canPay = useCan("payments"), canReverse = useCan("reverse");
  const canWrite = useCanWrite();
  const [busy, setBusy] = useState(false);
  const { data: staff } = useApi<Staff[]>(!trainerView && m.trainerId ? "/api/staff" : null);
  const left = m.status === "archived";
  const run = async (action: "unfreeze" | "restore", ok: { title: string; body?: string }) => {
    setBusy(true);
    await act(() => api.post(`/api/members/${m.id}/action`, { action }), ok);
    setBusy(false);
  };
  const waiting = (kind: Approval["kind"]) => d.requests.some((r) => r.kind === kind);

  return (
    <div className="space-y-4 p-5">
      <div className="rounded-[14px] border border-line bg-paper p-4">
        <div className="flex items-center justify-between">
          <StatusBadge status={m.status} />
          <span className={cx("inline-flex items-center gap-1.5 text-xs font-medium", m.access ? "text-paid" : "text-overdue")}>
            {m.access ? <DoorOpen size={14} /> : <Ban size={14} />}{m.access ? "Door access on" : "Door access paused"}
          </span>
        </div>
        <p className="mt-3 text-[22px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
          {left ? "No longer a member" : m.status === "frozen" ? `Frozen until ${fmtDate(m.frozenUntil!)}` : trainerView ? m.planName : `Fee due ${relDay(m.dueDate, today)}`}
        </p>
        {trainerView ? (!m.access && m.accessReason && <p className="text-sm text-ink-2">{m.accessReason}</p>) : (
          <>
            <p className="text-sm text-ink-2">
              {fmtDate(m.dueDate, { weekday: "short", day: "numeric", month: "long", year: "numeric" })} · {m.planName} · {pkr(m.price)} every {everyMonths(m.planMonths)}{m.customPrice != null && " (special price)"}
            </p>
            {!left && !m.access && m.accessReason && <p className="mt-1 text-sm text-overdue">{m.accessReason}</p>}
            {m.access && m.accessReason && m.overrideUntil && <p className="mt-1 text-sm text-due">Opened by staff until {fmtDateTime(m.overrideUntil)}</p>}
            {m.credit > 0 && <p className="mt-1 text-sm text-due">{pkr(m.credit)} already paid towards the next fee, {pkr(feeDue(m))} left</p>}
            {m.credit < 0 && <p className="mt-1 text-sm text-overdue">{pkr(-m.credit)} still owed from before, {pkr(feeDue(m))} in total</p>}
          </>
        )}
        {left && desk && (
          <div className="mt-4">
            {boss ? <Button size="sm" variant="dark" disabled={busy || !canWrite} onClick={() => run("restore", { title: `${m.name} is back`, body: "Take a payment to start their membership again." })}><Undo2 size={15} /> Bring back</Button>
              : <p className="text-sm text-ink-3">The owner or manager can bring them back.</p>}
          </div>
        )}
        {!left && desk && (
          <div className="mt-4 flex flex-wrap gap-2">
            {canPay && <Button size="sm" variant="dark" disabled={!canWrite} onClick={() => setOpen({ is: "pay" })}><Wallet size={15} /> Record payment</Button>}
            <Button size="sm" variant="wa" disabled={!canWrite || !m.phone || !m.optIn} title={!m.phone ? "No phone number" : !m.optIn ? "They haven't agreed to WhatsApp messages" : undefined} onClick={() => setOpen({ is: "remind" })}><MessageCircle size={15} /> Remind</Button>
            {m.status === "frozen"
              ? boss && <Button size="sm" disabled={busy || !canWrite} onClick={() => run("unfreeze", { title: "Freeze ended", body: "The days that weren't used were taken back off the due date." })}><Snowflake size={15} /> End freeze</Button>
              : m.status !== "lapsed" && <Button size="sm" disabled={!canWrite || waiting("freeze")} onClick={() => setOpen({ is: "action", kind: "freeze" })}><Snowflake size={15} /> Freeze</Button>}
            <Button size="sm" disabled={!canWrite || waiting("extend")} onClick={() => setOpen({ is: "action", kind: "extend" })}><CalendarPlus size={15} /> Extend</Button>
            {!m.access && <Button size="sm" disabled={!canWrite || waiting("override")} onClick={() => setOpen({ is: "action", kind: "override" })}><DoorOpen size={15} /> Let in for 24 h</Button>}
          </div>
        )}
      </div>

      {d.requests.length > 0 && (
        <ul className="space-y-1 rounded-[14px] border border-marigold/40 bg-marigold-soft p-4 text-sm text-due">
          {d.requests.map((r) => <li key={r.id} className="flex items-start gap-2"><Clock size={15} className="mt-0.5 shrink-0" /><span>{requestTitle(r)}: waiting for an answer. Asked by {r.requestedName}. <Link href="/app/approvals" className="underline">Open requests</Link></span></li>)}
        </ul>
      )}

      <dl className="grid grid-cols-2 gap-3 rounded-[14px] border border-line bg-paper p-4 text-sm">
        <Fact label="Member since">{fmtDate(m.joinDate, { day: "numeric", month: "short", year: "numeric" })}</Fact>
        <Fact label="Visits, last 30 days">{m.visits30} {comingLess(m, today) && <Pill tone="warn">Dropping off</Pill>}</Fact>
        <Fact label="Last visit">{m.lastVisit ? timeAgo(m.lastVisit) : "—"}</Fact>
        {!trainerView && (
          <Fact label="WhatsApp">
            <span className="flex flex-wrap items-center gap-2">
              <select className="rounded-md border border-line bg-paper px-1.5 py-0.5 text-sm" value={m.lang} disabled={!desk || !canWrite || left} aria-label="Message language"
                onChange={(e) => act(() => api.patch(`/api/members/${m.id}`, { lang: e.target.value }), { title: "Message language saved" })}>
                {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {!m.optIn && <Pill tone="bad">No opt-in</Pill>}
            </span>
          </Fact>
        )}
        {m.trainerId && !trainerView && <Fact label="Trainer">{staff?.find((s) => s.id === m.trainerId)?.name ?? "…"}</Fact>}
        {m.notes && <div className="col-span-2"><dt className="text-xs text-ink-3">Notes</dt><dd className="whitespace-pre-line break-words">{m.notes}</dd></div>}
        {desk && !left && (
          <div className="col-span-2 flex flex-wrap gap-2 border-t border-line pt-3">
            <Button size="sm" disabled={!canWrite} onClick={() => setOpen({ is: "edit" })}><Pencil size={14} /> Change details</Button>
            {boss && <Button size="sm" variant="danger" disabled={!canWrite} onClick={() => setOpen({ is: "action", kind: "archive" })}><UserMinus size={14} /> Mark as left</Button>}
          </div>
        )}
      </dl>

      {!trainerView && (
        <Box title="Payments">
          <ul className="divide-y divide-line">
            {d.payments.length === 0 && <li className="px-4 py-4 text-sm text-ink-3">No payments yet.</li>}
            {d.payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className={cx("font-medium", p.status === "reversed" && "text-ink-3 line-through")}>{pkr(p.amount)}</p>
                  <p className="text-xs text-ink-3">{fmtDateTime(p.paidAt)} · {METHOD_LABEL[p.method]} · receipt {p.receiptNo} · {p.recordedName}</p>
                  {p.status === "confirmed" && <p className="text-xs text-ink-3">{p.cycles > 0 ? `Paid until ${fmtLongDate(p.periodTo)}` : "Part payment"}{p.discount > 0 && ` · accepted ${pkr(p.discount)} short`}</p>}
                  {p.status === "reversed" && <p className="text-xs text-overdue">Reversed{by(p.reversedName)}: {p.reverseReason}</p>}
                </div>
                {p.status === "confirmed" && canReverse && canWrite && <button className="text-xs text-ink-3 underline hover:text-overdue" onClick={() => setOpen({ is: "reverse", payment: p })}>Reverse</button>}
              </li>
            ))}
          </ul>
        </Box>
      )}
      <Activity d={d} />
    </div>
  );
}

function Activity({ d }: { d: MemberDetail }) {
  const [all, setAll] = useState(false);
  const rows = [
    ...d.messages.map((x) => ({ id: x.id, at: x.sentAt ?? x.createdAt, icon: <MessageCircle size={14} />, text: messageText(x) })),
    ...d.checkins.map((c) => ({ id: c.id, at: c.at, icon: c.result === "allowed" ? <Fingerprint size={14} /> : <Ban size={14} className="text-overdue" />, text: c.result === "allowed" ? `Checked in ${BY[c.method] ?? ""}` : `Turned away${c.reason ? `: ${c.reason}` : ""}` })),
    ...d.events.map((e) => ({ id: e.id, at: e.at, icon: <Clock size={14} />, text: eventText(e) })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <Box title="Recent activity" action={rows.length > 10 && <button className="text-xs text-ink-3 underline" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${rows.length}`}</button>}>
      <ul className="divide-y divide-line text-sm">
        {rows.length === 0 && <li className="px-4 py-4 text-ink-3">Nothing yet.</li>}
        {(all ? rows : rows.slice(0, 10)).map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5"><span className="text-ink-3">{x.icon}</span><span className="min-w-0 flex-1 break-words">{x.text}</span><span className="shrink-0 text-xs text-ink-3">{fmtDateTime(x.at)}</span></li>
        ))}
      </ul>
    </Box>
  );
}
