"use client";
import { Ban, CheckCheck, Clock, MessageCircle, SlidersHorizontal, Wallet } from "lucide-react";
import { useState } from "react";
import { clock, owedBy, useRenewals } from "@/components/renewals";
import { Button, cx } from "@/components/ui";
import { diffDays } from "@/lib/dates";
import { fmtDate, num, pkr, relDay, timeAgo } from "@/lib/format";
import { feeDue, nDays, statusWords } from "@/lib/members";
import type { Member } from "@/lib/types";
import { AppHeader, Group, IconTile, Nothing, Row, Waiting } from "../kit";
import { PersonRow, RoundAction, Whole } from "./PersonRow";

type Screen = ReturnType<typeof useRenewals>;
/** A few of each group, so all three are close. Then as many again as a list stays quick with. */
const FIRST = 8, MORE = 60;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

function Person({ m, today, desk, canWrite, openMember, remind, record }: { m: Member } & Pick<Screen, "today" | "desk" | "canWrite" | "openMember" | "remind" | "record">) {
  const d = diffDays(m.dueDate, today), r = m.lastReminder;
  return (
    <PersonRow name={m.name} onOpen={() => openMember(m.id)}
      line={<>
        <Whole className="font-medium text-ink">{pkr(feeDue(m))}</Whole>{m.credit > 0 && <> <Whole>left of {pkr(m.price)}</Whole></>}
        {" · "}{d < 0 ? <Whole className="text-overdue">{nDays(-d)} late</Whole> : d === 0 ? "today" : <Whole>{fmtDate(m.dueDate)}, {relDay(m.dueDate, today)}</Whole>}
      </>}
      note={<>
        {r ? <><span className="sr-only">Last reminder: </span>{r.status === "read" ? <CheckCheck size={14} aria-hidden className="-mt-0.5 mr-1 inline text-[#2f8fd8]" /> : <MessageCircle size={13} aria-hidden className="-mt-0.5 mr-1 inline" />}{capital(statusWords(r.status))} {timeAgo(r.at)}</> : "No reminder yet"}
        {!m.phone ? <> · <Whole className="text-overdue">no phone number</Whole></> : !m.optIn && <> · <Whole className="text-overdue">no WhatsApp opt-in</Whole></>}
        {!m.access && <> · <Whole className="text-overdue"><Ban size={12} aria-hidden className="-mt-0.5 mr-1 inline" />door paused</Whole></>}
      </>}>
      {desk && <>
        <RoundAction tone="wa" label={`Remind ${m.name}`} disabled={!canWrite || !m.optIn || !m.phone} onClick={() => remind([m.id])}><MessageCircle size={20} aria-hidden /></RoundAction>
        <RoundAction label={`Record payment for ${m.name}`} disabled={!canWrite} onClick={() => record(m.id)}><Wallet size={20} aria-hidden /></RoundAction>
      </>}
    </PersonRow>
  );
}

function Lane({ lane, ...s }: { lane: Screen["lanes"][number] } & Screen) {
  const [show, setShow] = useState(FIRST);
  const { items } = lane, left = items.length - show, next = Math.min(left, MORE);
  return (
    <section className="mb-7" aria-label={lane.title}>
      <div className="mb-2.5 flex items-center justify-between gap-3 px-1">
        <div className="min-w-0">
          <h2 className="flex items-baseline gap-2 text-[20px] font-bold leading-tight">{lane.title} <span className={cx("num", lane.tone === "bad" && items.length ? "text-overdue" : "text-ink-3")}>{num(items.length)}</span></h2>
          <p className="mt-0.5 text-[14px] leading-snug text-ink-3">{items.length > 0 && <><Whole className="font-medium text-ink">{pkr(owedBy(items))}</Whole> · </>}{lane.sub}</p>
        </div>
        {items.length > 0 && s.desk && <Button size="sm" variant="wa" className="shrink-0 app:h-11!" disabled={!s.canWrite} onClick={() => s.remind(items.map((m) => m.id))}><MessageCircle size={17} aria-hidden /> Remind all</Button>}
      </div>
      <div className="overflow-hidden rounded-[18px] bg-paper">
        {items.length === 0 ? <p className="px-4 py-4 text-[15px] text-ink-3">Nobody here.</p> : (
          <ul aria-label={lane.title} className="divide-y divide-line">
            {items.slice(0, show).map((m) => <Person key={m.id} m={m} {...s} />)}
          </ul>
        )}
        {left > 0 && <button type="button" onClick={() => setShow(show + next)} className="h-[52px] w-full border-t border-line text-[15px] font-medium active:bg-chalk">{next === left ? `Show all ${num(items.length)}` : `Show ${next} more`}</button>}
      </div>
    </section>
  );
}

/** Who has to pay, the longest overdue first, with a reminder and a payment one tap away. */
export function RenewalsPhone() {
  const s = useRenewals(), { gym, owner, members, error, reload, when, auto, lanes, scheduled, windows } = s;
  const everyone = lanes.flatMap((l) => l.items);
  return (
    <>
      <AppHeader title="Renewals" sub={members && everyone.length ? <><span className="font-medium text-white">{pkr(owedBy(everyone))}</span> to collect from {num(everyone.length)} {everyone.length === 1 ? "member" : "members"}</> : "Who is overdue, due today or due in the next 7 days"} />
      {!members ? (error ? <Nothing title="Renewals couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : <Waiting rows={7} />)
        : everyone.length === 0 ? <div className="mb-7"><Nothing title="Nobody has to renew" body="Members show up here 7 days before their fee is due." /></div>
        : lanes.map((lane) => <Lane key={lane.key} lane={lane} {...s} />)}
      <Group title="Automatic reminders">
        {auto && members && <Row lead={<IconTile><Clock size={20} /></IconTile>} title={`${num(scheduled)} ${scheduled === 1 ? "reminder" : "reminders"} tomorrow`}
          sub={`Ready at ${clock(gym.remindTime)}, ${gym.waMode === "click" ? "for staff to send from the gym phone" : `sent from ${gym.waMode === "own" ? "your gym's number" : "the Nafaro shared number"}`}.`} />}
        <Row href="/app/whatsapp?open=schedule" lead={<IconTile><SlidersHorizontal size={20} /></IconTile>} title={!owner ? "See the schedule" : auto ? "Change the schedule" : "Turn them on"} sub={auto ? `Prepared ${when} the fee date.` : "Automatic reminders are off."} />
      </Group>
      {windows}
    </>
  );
}
