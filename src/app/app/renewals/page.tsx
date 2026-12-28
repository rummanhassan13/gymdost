"use client";
import { Ban, CheckCheck, Clock, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { RenewalsPhone } from "@/components/phone/screens/Renewals";
import { usePhone } from "@/components/phone/use-phone";
import { clock, owedBy, useRenewals } from "@/components/renewals";
import { Avatar, Button, cx, Empty, PageHead, Panel } from "@/components/ui";
import { diffDays } from "@/lib/dates";
import { fmtDate, fmtTime, pkr, timeAgo } from "@/lib/format";
import { feeDue, messageText } from "@/lib/members";

const FIRST = 60;

export default function RenewalsPage() { return usePhone() ? <RenewalsPhone /> : <RenewalsWide />; }

function RenewalsWide() {
  const { gym, today, desk, owner, canWrite, members, error, reload, when, auto, lanes, scheduled, openMember, remind, record, windows } = useRenewals();
  const [full, setFull] = useState<string | null>(null);

  return (
    <>
      <PageHead title="Renewals" sub={<>
        {auto ? <>WhatsApp reminders are prepared {when} the fee date.</> : <>Automatic reminders are off.</>}{" "}
        <Link href="/app/whatsapp?open=schedule" className="underline">{!owner ? "See the schedule" : auto ? "Change the schedule" : "Turn them on"}</Link>
      </>} />

      {auto && members && (
        <Panel className="mb-4 flex flex-wrap items-center gap-4 px-5 py-4">
          <Clock size={20} className="text-ink-3" />
          <p className="min-w-[200px] flex-1 text-sm">
            <span className="font-medium">{scheduled} {scheduled === 1 ? "reminder" : "reminders"}</span> will be ready tomorrow at {clock(gym.remindTime)}, {gym.waMode === "click" ? "for staff to send from the gym phone" : `sent from ${gym.waMode === "own" ? "your gym's number" : "the Nafaro shared number"}`}.
          </p>
        </Panel>
      )}

      {!members ? (
        <Panel>{error ? <Empty title="Renewals couldn't be loaded" body={error.message} action={<Button onClick={() => reload()}>Try again</Button>} /> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>}</Panel>
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          {lanes.map((lane) => (
            <Panel key={lane.key} className="flex flex-col overflow-hidden">
              <div className={cx("flex items-center justify-between gap-3 border-b px-5 py-4", lane.tone === "bad" ? "border-overdue/20 bg-overdue-soft" : lane.tone === "today" ? "border-marigold/40 bg-marigold-soft" : "border-line")}>
                <div>
                  <h2 className="text-[17px] font-bold">{lane.title} <span className="text-ink-3">{lane.items.length}</span></h2>
                  <p className="text-xs text-ink-2">{lane.sub} · <span className="whitespace-nowrap">{pkr(owedBy(lane.items))}</span></p>
                </div>
                {lane.items.length > 0 && desk && <Button size="sm" variant="wa" disabled={!canWrite} onClick={() => remind(lane.items.map((m) => m.id))}><MessageCircle size={15} /> Remind all</Button>}
              </div>
              <ul className="max-h-[62vh] flex-1 divide-y divide-line overflow-auto" aria-label={lane.title}>
                {lane.items.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">Nobody here.</li>}
                {(full === lane.key ? lane.items : lane.items.slice(0, FIRST)).map((m) => {
                  const d = diffDays(m.dueDate, today);
                  const r = m.lastReminder;
                  return (
                    <li key={m.id} className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => openMember(m.id)}>
                          <Avatar name={m.name} size={32} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{m.name}</span>
                            <span className="block text-xs text-ink-3">{fmtDate(m.dueDate)} · {d < 0 ? `${-d}d late` : d === 0 ? "today" : `in ${d}d`} · <span className="whitespace-nowrap">{pkr(feeDue(m))}</span>{m.credit > 0 && ` left of ${pkr(m.price)}`}</span>
                          </span>
                        </button>
                        {desk && <>
                          <Button size="sm" variant="ghost" disabled={!canWrite || !m.optIn || !m.phone} onClick={() => remind([m.id])} aria-label={`Remind ${m.name}`}><MessageCircle size={16} /></Button>
                          <Button size="sm" variant="ghost" disabled={!canWrite} onClick={() => record(m.id)} aria-label={`Record payment for ${m.name}`}><Wallet size={16} /></Button>
                        </>}
                      </div>
                      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 pl-11 text-xs text-ink-3">
                        {r ? <span className="inline-flex items-center gap-1" title={`${fmtDate(r.at)}, ${fmtTime(r.at)}`}>{r.status === "read" && <CheckCheck size={13} className="text-[#2f8fd8]" />}{messageText(r)} {timeAgo(r.at)}</span> : <span>No reminder yet</span>}
                        {!m.phone ? <span className="text-overdue">· no phone number</span> : !m.optIn && <span className="text-overdue">· no WhatsApp opt-in</span>}
                        {!m.access && <span className="inline-flex items-center gap-1 text-overdue">· <Ban size={11} /> door paused</span>}
                      </p>
                    </li>
                  );
                })}
                {full !== lane.key && lane.items.length > FIRST && <li className="px-5 py-3 text-center"><Button size="sm" onClick={() => setFull(lane.key)}>Show all {lane.items.length}</Button></li>}
              </ul>
            </Panel>
          ))}
        </div>
      )}

      {windows}
    </>
  );
}
