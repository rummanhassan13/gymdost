"use client";
import { Ban, CalendarPlus, Clock, DoorOpen, Ellipsis, Fingerprint, MessageCircle, Pencil, Phone, Snowflake, Undo2, UserMinus, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { by, displayPhone, fmtDate, fmtDateTime, fmtLongDate, pkr, relDay, timeAgo } from "@/lib/format";
import { comingLess, everyMonths, feeDue, requestTitle } from "@/lib/members";
import { LANG_LABEL } from "@/lib/templates";
import { METHOD_LABEL } from "@/lib/types";
import { activityOf, creditText, overrideText, useMemberDo, type MemberDetail, type Open } from "../../member-detail";
import { useToday } from "../../session";
import { Avatar, Button, cx, Modal, Pill, StatusBadge } from "../../ui";
import { Group, IconTile, Row } from "../kit";
import { SheetFoot } from "../sheet";

/* The member screen of the phone app. What it may show and do comes from member-detail.ts, the same as the wide panel. */
type Part = { d: MemberDetail; setOpen: (o: Open) => void };

function Round({ icon, label, name, main, ...rest }: { icon: ReactNode; label: string; /** The whole sentence for a screen reader */ name?: string; main?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={name} {...rest} className="group flex min-w-0 flex-1 flex-col items-center gap-2 text-[13px] font-medium leading-none text-white/85 disabled:opacity-40">
      <span aria-hidden className={cx("flex size-[54px] items-center justify-center rounded-full transition-transform group-active:scale-90", main ? "bg-marigold text-iron" : "bg-white/12 text-white")}>{icon}</span>
      <span className="max-w-full truncate leading-[1.2]">{label}</span>
    </button>
  );
}

/** The dark part: who it is, how they stand, what is due and the things you do most. */
export function MemberHero({ d, setOpen }: Part) {
  const m = d.member, today = useToday();
  const { trainerView, boss, desk, canPay, canWrite, busy, left, waiting, noMessages, restore } = useMemberDo(d);
  const frozen = m.status === "frozen", fee = !trainerView && !left;
  const due = feeDue(m);
  // Someone who owes nothing yet gets the date first, everyone else the amount
  const owes = fee && !frozen && m.status !== "active" && due > 0;
  return (
    <>
      <div className="flex items-center gap-3.5">
        <Avatar name={m.name} size={56} />
        <div className="min-w-0 flex-1">
          <h1 className="text-balance break-words text-[22px] font-bold leading-[1.12] tracking-[-0.02em]">{m.name}</h1>
          <div className="mt-0.5 flex min-h-6 flex-wrap items-center gap-x-3 text-[15px] text-white/65">
            <span>Number {m.code}</span>
            {m.phone ? <a href={`tel:${m.phone}`} aria-label={`Call ${displayPhone(m.phone)}`} className="num -my-2.5 flex min-h-11 items-center gap-1.5 font-medium text-white active:opacity-70"><Phone size={15} aria-hidden className="text-marigold" />{displayPhone(m.phone)}</a>
              : m.phone === null && <span>No phone</span>}
          </div>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <StatusBadge status={m.status} />
        <Pill tone={m.access ? "ok" : "bad"}>{m.access ? <DoorOpen size={13} aria-hidden /> : <Ban size={13} aria-hidden />}{m.access ? "Door on" : "Door paused"}</Pill>
      </div>
      <p className="mt-2.5 text-balance font-display text-[34px] font-extrabold leading-[1.04] tracking-[-0.03em]">
        {left ? "No longer a member" : frozen ? `Frozen until ${fmtDate(m.frozenUntil!)}` : trainerView ? m.planName : owes ? pkr(due) : `Fee due ${relDay(m.dueDate, today)}`}{!owes && <span aria-hidden className="text-marigold">.</span>}
      </p>
      {fee && (
        <div className="mt-1.5 space-y-0.5 text-[15px] leading-snug text-white/65">
          <p className="text-white">{frozen ? `${pkr(due)} due on ${fmtLongDate(m.dueDate)}` : `${owes ? `Due ${relDay(m.dueDate, today)}, ` : ""}${fmtDate(m.dueDate, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}`}</p>
          <p>{m.planName}, {pkr(m.price)} every {everyMonths(m.planMonths)}{m.customPrice != null && " (special price)"}</p>
        </div>
      )}

      {left && desk && (boss ? <Button variant="primary" className="mt-5 w-full" disabled={busy || !canWrite} onClick={restore}><Undo2 size={19} aria-hidden /> Bring back</Button>
        : <p className="mt-3 text-[15px] text-white/65">The owner or manager can bring them back.</p>)}
      {!left && desk && (
        <>
          <div className="mt-6 flex justify-between gap-1">
            {canPay && <Round main icon={<Wallet size={23} />} label="Payment" name="Record payment" disabled={!canWrite} onClick={() => setOpen({ is: "pay" })} />}
            <Round icon={<MessageCircle size={23} />} label="WhatsApp" name="Remind on WhatsApp" disabled={!canWrite || !!noMessages} onClick={() => setOpen({ is: "remind" })} />
            {frozen ? boss && <Round icon={<Snowflake size={23} />} label="End freeze" disabled={busy || !canWrite} onClick={() => setOpen({ is: "unfreeze" })} />
              : m.status !== "lapsed" && <Round icon={<Snowflake size={23} />} label="Freeze" disabled={!canWrite || waiting("freeze")} onClick={() => setOpen({ is: "action", kind: "freeze" })} />}
            <Round icon={<CalendarPlus size={23} />} label="Extend" disabled={!canWrite || waiting("extend")} onClick={() => setOpen({ is: "action", kind: "extend" })} />
            <Round icon={<Ellipsis size={23} />} label="More" name="More for this member" disabled={!canWrite} onClick={() => setOpen({ is: "more" })} />
          </div>
          {noMessages && <p className="mt-3 text-[13px] leading-snug text-white/65">No WhatsApp messages: {noMessages === "No phone number" ? "no phone number" : "they haven't agreed to them yet"}.</p>}
        </>
      )}
    </>
  );
}

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex min-h-[52px] items-center justify-between gap-4 px-4 py-2"><dt className="shrink-0 text-[15px] text-ink-3">{label}</dt><dd className="min-w-0 break-words text-right text-[15px] font-medium">{children}</dd></div>
);
const ShowAll = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button type="button" onClick={onClick} className="flex min-h-[52px] w-full items-center justify-center px-4 text-[15px] font-medium active:bg-chalk">{children}</button>;

const ACTIVITY = { message: <MessageCircle size={18} />, in: <Fingerprint size={18} />, stopped: <Ban size={18} className="text-overdue" />, event: <Clock size={18} /> };
const FIRST = 5;

/** The light part: what needs an answer first, then details, payments and what happened. */
export function MemberBody({ d, setOpen }: Part) {
  const m = d.member, today = useToday();
  const { trainerView, desk, canReverse, canWrite, left, waiting, trainerName, setLang } = useMemberDo(d);
  const [pays, setPays] = useState(FIRST), [things, setThings] = useState(FIRST);
  const activity = activityOf(d);
  const opened = trainerView ? null : overrideText(m), credit = trainerView ? null : creditText(m);
  const paused = !left && !m.access;
  return (
    <div className="px-4 pt-1">
      {(paused || opened || credit) && (
        <Group>
          {paused && <Row lead={<IconTile><Ban size={20} className="text-overdue" /></IconTile>} title="The door doesn't open" sub={m.accessReason ?? undefined} />}
          {paused && desk && <div className="px-4 py-3"><Button className="w-full" disabled={!canWrite || waiting("override")} onClick={() => setOpen({ is: "action", kind: "override" })}><DoorOpen size={19} aria-hidden /> Let in for 24 hours</Button></div>}
          {opened && <p className="flex items-start gap-3 px-4 py-3.5 text-[15px] leading-snug text-due"><DoorOpen size={19} aria-hidden className="mt-0.5 shrink-0" />{opened}</p>}
          {credit && <p className={cx("flex items-start gap-3 px-4 py-3.5 text-[15px] leading-snug", m.credit > 0 ? "text-due" : "text-overdue")}><Wallet size={19} aria-hidden className="mt-0.5 shrink-0" />{credit}</p>}
        </Group>
      )}
      {d.requests.length > 0 && (
        <ul className="mb-5 rounded-[18px] bg-marigold-soft px-4 py-1.5 text-[15px] leading-snug text-due">
          {d.requests.map((r) => <li key={r.id} className="flex items-start gap-2.5 py-2.5"><Clock size={18} aria-hidden className="mt-0.5 shrink-0" /><span>{requestTitle(r)}: waiting for an answer. Asked by {r.requestedName}. <Link href="/app/approvals" className="-my-3 inline-block py-3 font-medium underline">Open requests</Link></span></li>)}
        </ul>
      )}

      <section className="mb-5" aria-label="Details">
        <h2 className="mb-2 px-1 text-[17px] font-bold">Details</h2>
        <div className="overflow-hidden rounded-[18px] bg-paper">
          <dl className="divide-y divide-line">
            <Fact label="Member since">{fmtDate(m.joinDate, { day: "numeric", month: "short", year: "numeric" })}</Fact>
            <Fact label="Visits, last 30 days">{comingLess(m, today) && <Pill tone="warn">Dropping off</Pill>} {m.visits30}</Fact>
            <Fact label="Last visit">{m.lastVisit ? timeAgo(m.lastVisit) : "None yet"}</Fact>
            {m.trainerId && !trainerView && <Fact label="Trainer">{trainerName}</Fact>}
            {!trainerView && (
              <Fact label="Messages in">
                <select className="-mr-1 h-11 max-w-full rounded-[12px] border border-edge bg-paper px-3 text-base font-medium disabled:opacity-60" value={m.lang} disabled={!desk || !canWrite || left} aria-label="Message language" onChange={(e) => setLang(e.target.value)}>
                  {Object.entries(LANG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Fact>
            )}
            {!trainerView && <Fact label="WhatsApp messages">{m.optIn ? "Agreed" : <Pill tone="bad">Not agreed</Pill>}</Fact>}
            {m.notes && <div className="px-4 py-3.5"><dt className="text-[15px] text-ink-3">Notes</dt><dd className="mt-1 whitespace-pre-line break-words text-[15px] leading-relaxed">{m.notes}</dd></div>}
          </dl>
          {desk && !left && <div className="border-t border-line"><Row lead={<IconTile><Pencil size={18} /></IconTile>} title="Change details" disabled={!canWrite} onClick={() => setOpen({ is: "edit" })} /></div>}
        </div>
      </section>

      {!trainerView && (
        <Group title="Payments">
          {d.payments.length === 0 && <p className="px-4 py-5 text-[15px] text-ink-3">No payments yet.</p>}
          {d.payments.slice(0, pays).map((p) => (
            <div key={p.id} className="flex items-start gap-3 px-4 py-3.5">
              <div className="min-w-0 flex-1 text-[14px] leading-snug text-ink-3">
                <p className={cx("num text-[16px] font-semibold text-ink", p.status === "reversed" && "text-ink-3! line-through")}>{pkr(p.amount)}</p>
                <p className="mt-0.5">{fmtDateTime(p.paidAt)}, {METHOD_LABEL[p.method]}</p>
                {p.status === "confirmed" && <p>{p.cycles > 0 ? `Paid until ${fmtLongDate(p.periodTo)}` : "Part payment"}{p.discount > 0 && `, accepted ${pkr(p.discount)} short`}</p>}
                <p>Receipt {p.receiptNo}, {p.recordedName}</p>
                {p.status === "reversed" && <p className="text-overdue">Reversed{by(p.reversedName)}: {p.reverseReason}</p>}
              </div>
              {p.status === "confirmed" && canReverse && canWrite && <button type="button" aria-label={`Reverse receipt ${p.receiptNo}`} className="-my-2 -mr-2 flex min-h-11 shrink-0 items-center px-2 text-[14px] font-medium text-overdue" onClick={() => setOpen({ is: "reverse", payment: p })}>Reverse</button>}
            </div>
          ))}
          {d.payments.length > pays && <ShowAll onClick={() => setPays(Infinity)}>Show all {d.payments.length} payments</ShowAll>}
        </Group>
      )}

      <Group title="Activity">
        {activity.length === 0 && <p className="px-4 py-5 text-[15px] text-ink-3">Nothing yet.</p>}
        {activity.slice(0, things).map((x) => (
          <div key={x.id} className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden className="mt-0.5 shrink-0 text-ink-3">{ACTIVITY[x.kind]}</span>
            <p className="min-w-0 flex-1 break-words text-[15px] leading-snug">{x.text}<span className="mt-0.5 block text-[13px] text-ink-3">{fmtDateTime(x.at)}</span></p>
          </div>
        ))}
        {activity.length > things && <ShowAll onClick={() => setThings(Infinity)}>Show all {activity.length}</ShowAll>}
      </Group>
    </div>
  );
}

/** What the round "More" button opens. */
export function MemberMore({ d, setOpen }: Part) {
  const m = d.member, { boss, canWrite, waiting } = useMemberDo(d);
  return (
    <Modal open title={m.name} onClose={() => setOpen(null)}>
      <div className="-mx-5 divide-y divide-line">
        <Row lead={<IconTile><Pencil size={18} /></IconTile>} title="Change details" sub="Name, number, plan, trainer, notes" disabled={!canWrite} onClick={() => setOpen({ is: "edit" })} />
        {!m.access && <Row lead={<IconTile><DoorOpen size={18} /></IconTile>} title="Let in for 24 hours" sub="The fee stays due" disabled={!canWrite || waiting("override")} onClick={() => setOpen({ is: "action", kind: "override" })} />}
      </div>
      {boss && <Button variant="danger" className="mt-4 w-full" disabled={!canWrite} onClick={() => setOpen({ is: "action", kind: "archive" })}><UserMinus size={18} aria-hidden /> Mark as left</Button>}
    </Modal>
  );
}

/** Ending a freeze moves the fee, so on a phone, where a finger slips, it asks first. */
export function EndFreeze({ d, setOpen }: Part) {
  const m = d.member, { busy, canWrite, unfreeze } = useMemberDo(d);
  return (
    <Modal open title="End the freeze?" onClose={() => setOpen(null)}>
      <p className="text-[16px] leading-snug text-ink-2">{m.name} can come in again from today. The days that weren&apos;t used are taken back off the due date.</p>
      <SheetFoot><Button variant="dark" className="w-full" disabled={busy || !canWrite} onClick={async () => { await unfreeze(); setOpen(null); }}>{busy ? "Saving…" : "End freeze now"}</Button></SheetFoot>
    </Modal>
  );
}
