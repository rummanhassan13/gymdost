"use client";
import { Ban, CalendarPlus, Clock, DoorOpen, Fingerprint, MessageCircle, Pencil, Snowflake, Undo2, UserMinus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { by, displayPhone, fmtDate, fmtDateTime, fmtLongDate, pkr, relDay, timeAgo } from "@/lib/format";
import { comingLess, everyMonths, matchesMember, requestTitle } from "@/lib/members";
import { LANG_LABEL } from "@/lib/templates";
import { type Member, METHOD_LABEL } from "@/lib/types";
import { MemberActionModal } from "./member-actions";
import { activityOf, creditText, overrideText, useMemberDo, type MemberDetail, type Open } from "./member-detail";
import { MemberFormModal } from "./member-form";
import { ReminderModal } from "./messages";
import { RecordPaymentModal, ReversePaymentModal } from "./payments";
import { Waiting } from "./phone/kit";
import { MemberRow } from "./phone/MemberRow";
import { EndFreeze, MemberBody, MemberHero, MemberMore } from "./phone/screens/Member";
import { usePhone } from "./phone/use-phone";
import { useToday } from "./session";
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
  const phone = usePhone(), today = useToday();
  const found = q.trim().length < 2 ? [] : (data ?? []).filter((m) => m.status !== "archived" && matchesMember(m, q));
  return (
    <div>
      <Field label="Member" hint="Search by name, phone or number">
        <input className={inputCls} value={q} autoFocus={autoFocus} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Ali or 0300…" autoComplete="off" autoCapitalize="words" enterKeyHint="search"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (found.length === 1) onPick(found[0]); } }} />
      </Field>
      {error && !data && <p className="mt-2 text-sm text-overdue">{error.message}</p>}
      {q.trim().length >= 2 && data && !found.length && <p className="mt-2 text-sm text-ink-3">Nobody matches.</p>}
      {found.length > 0 && (
        <div className="mt-2 divide-y divide-line rounded-[10px] border border-line app:-mx-5 app:overflow-hidden app:rounded-none app:border-x-0">
          {found.slice(0, 6).map((m) => phone ? <MemberRow key={m.id} member={m} today={today} onTap={() => onPick(m)} say="number" /> : <button key={m.id} type="button" onClick={() => onPick(m)} className="block w-full px-3 py-2 text-sm hover:bg-chalk"><MemberLine member={m} /></button>)}
          {found.length > 6 && <p className="px-3 py-2 text-xs text-ink-3">{found.length - 6} more. Type more of the name.</p>}
        </div>
      )}
    </div>
  );
}

/** Everything about one member, with what the signed-in person may do. */
export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  const { data, error } = useApi<MemberDetail>(memberId ? `/api/members/${memberId}` : null);
  const [open, setOpen] = useState<Open>(null);
  const phone = usePhone();
  if (!memberId) return null;
  const close = () => setOpen(null);
  // While the next member loads, the previous answer is still around: never show or act on the wrong person.
  const d = data?.member.id === memberId ? data : null;
  const m = d?.member;
  return (
    <>
      <Drawer open onClose={() => { if (!open) onClose(); }} hero={phone && d ? <MemberHero d={d} setOpen={setOpen} /> : undefined} title={
        phone ? <p className="truncate">{m?.name ?? "Member"}</p> : m ? (
          <div className="flex items-center gap-3">
            <Avatar name={m.name} size={40} />
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold">{m.name}</p>
              <p className="text-xs text-ink-3">Number {m.code}{m.phone !== undefined && ` · ${displayPhone(m.phone)}`}</p>
            </div>
          </div>
        ) : <p className="text-[17px] font-semibold">Member</p>
      }>
        {d ? (phone ? <MemberBody d={d} setOpen={setOpen} /> : <Detail d={d} setOpen={setOpen} />)
          : error ? <Empty title="This member couldn't be opened" body={error.message} />
          : phone ? <div className="p-4"><Waiting /></div> : <p className="p-8 text-center text-sm text-ink-3">Loading…</p>}
      </Drawer>
      {m && open?.is === "pay" && <RecordPaymentModal open onClose={close} memberId={m.id} />}
      {m && open?.is === "remind" && <ReminderModal open onClose={close} memberIds={[m.id]} />}
      {m && open?.is === "edit" && <MemberFormModal member={m} onClose={close} />}
      {d && open?.is === "more" && <MemberMore d={d} setOpen={setOpen} />}
      {d && open?.is === "unfreeze" && <EndFreeze d={d} setOpen={setOpen} />}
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
  const today = useToday();
  const { trainerView, boss, desk, canPay, canReverse, canWrite, busy, left, waiting, noMessages, trainerName, restore, unfreeze, setLang } = useMemberDo(d);
  const opened = overrideText(m), credit = creditText(m);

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
            {opened && <p className="mt-1 text-sm text-due">{opened}</p>}
            {credit && <p className={cx("mt-1 text-sm", m.credit > 0 ? "text-due" : "text-overdue")}>{credit}</p>}
          </>
        )}
        {left && desk && (
          <div className="mt-4">
            {boss ? <Button size="sm" variant="dark" disabled={busy || !canWrite} onClick={restore}><Undo2 size={15} /> Bring back</Button>
              : <p className="text-sm text-ink-3">The owner or manager can bring them back.</p>}
          </div>
        )}
        {!left && desk && (
          <div className="mt-4 flex flex-wrap gap-2">
            {canPay && <Button size="sm" variant="dark" disabled={!canWrite} onClick={() => setOpen({ is: "pay" })}><Wallet size={15} /> Record payment</Button>}
            <Button size="sm" variant="wa" disabled={!canWrite || !!noMessages} title={noMessages} onClick={() => setOpen({ is: "remind" })}><MessageCircle size={15} /> Remind</Button>
            {m.status === "frozen"
              ? boss && <Button size="sm" disabled={busy || !canWrite} onClick={unfreeze}><Snowflake size={15} /> End freeze</Button>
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
                onChange={(e) => setLang(e.target.value)}>
                {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              {!m.optIn && <Pill tone="bad">No opt-in</Pill>}
            </span>
          </Fact>
        )}
        {m.trainerId && !trainerView && <Fact label="Trainer">{trainerName}</Fact>}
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

const ACTIVITY_ICON = { message: <MessageCircle size={14} />, in: <Fingerprint size={14} />, stopped: <Ban size={14} className="text-overdue" />, event: <Clock size={14} /> };
function Activity({ d }: { d: MemberDetail }) {
  const [all, setAll] = useState(false);
  const rows = activityOf(d);
  return (
    <Box title="Recent activity" action={rows.length > 10 && <button className="text-xs text-ink-3 underline" onClick={() => setAll(!all)}>{all ? "Show less" : `Show all ${rows.length}`}</button>}>
      <ul className="divide-y divide-line text-sm">
        {rows.length === 0 && <li className="px-4 py-4 text-ink-3">Nothing yet.</li>}
        {(all ? rows : rows.slice(0, 10)).map((x) => (
          <li key={x.id} className="flex items-center gap-3 px-4 py-2.5"><span className="text-ink-3">{ACTIVITY_ICON[x.kind]}</span><span className="min-w-0 flex-1 break-words">{x.text}</span><span className="shrink-0 text-xs text-ink-3">{fmtDateTime(x.at)}</span></li>
        ))}
      </ul>
    </Box>
  );
}
