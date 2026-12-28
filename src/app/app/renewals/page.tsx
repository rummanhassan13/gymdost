"use client";
import { Ban, CheckCheck, Clock, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { ReminderModal } from "@/components/messages";
import { RecordPaymentModal } from "@/components/payments";
import { useCan, useCanWrite, useGym, useToday } from "@/components/session";
import { Avatar, Button, cx, Empty, PageHead, Panel } from "@/components/ui";
import { useApi } from "@/lib/api";
import { addDays, diffDays } from "@/lib/dates";
import { fmtDate, fmtTime, pkr, timeAgo } from "@/lib/format";
import { feeDue, messageText, nDays, remindedOn } from "@/lib/members";
import type { Gym, Member } from "@/lib/types";

const FIRST = 60;
/** "10:00" as people say it, whatever zone the browser is in. */
const clock = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

function schedule(g: Gym) {
  const parts = [g.remindDaysBefore > 0 && `${nDays(g.remindDaysBefore)} before`, g.remindOnDay && "on the day", g.remindDaysAfter > 0 && `${nDays(g.remindDaysAfter)} after`].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
}

export default function RenewalsPage() {
  const gym = useGym();
  const today = useToday();
  const desk = useCan("payments"), owner = useCan("admin");
  const canWrite = useCanWrite();
  const { data: members, error, reload } = useApi<Member[]>("/api/members");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const [full, setFull] = useState<string | null>(null);
  const when = schedule(gym);
  const auto = gym.autoReminders && !!when;

  const lanes = useMemo(() => {
    const by = (s: Member["status"]) => (members ?? []).filter((m) => m.status === s).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name));
    return [
      { key: "overdue", title: "Overdue", sub: gym.graceDays ? `Door pauses after ${nDays(gym.graceDays)}` : "Door pauses the day after", items: by("overdue"), tone: "bad" as const },
      { key: "today", title: "Due today", sub: auto && gym.remindOnDay ? `Reminder is ready at ${clock(gym.remindTime)}` : "No automatic reminder on the day", items: by("due_today"), tone: "today" as const },
      { key: "week", title: "Next 7 days", sub: auto && gym.remindDaysBefore ? `First reminder ${nDays(gym.remindDaysBefore)} before` : "No automatic reminder before", items: by("due_soon"), tone: "soon" as const },
    ];
  }, [members, gym, auto]);
  const tomorrow = addDays(today, 1);
  const scheduled = auto ? (members ?? []).filter((m) => remindedOn(m, tomorrow, gym)).length : 0;

  return (
    <>
      <PageHead title="Renewals" sub={<>
        {auto ? <>WhatsApp reminders are prepared {when} the fee date.</> : <>Automatic reminders are off.</>}{" "}
        <Link href="/app/whatsapp" className="underline">{!owner ? "See the schedule" : auto ? "Change the schedule" : "Turn them on"}</Link>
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
                  <p className="text-xs text-ink-2">{lane.sub} · <span className="whitespace-nowrap">{pkr(lane.items.reduce((a, m) => a + feeDue(m), 0))}</span></p>
                </div>
                {lane.items.length > 0 && desk && <Button size="sm" variant="wa" disabled={!canWrite} onClick={() => setRemind(lane.items.map((m) => m.id))}><MessageCircle size={15} /> Remind all</Button>}
              </div>
              <ul className="max-h-[62vh] flex-1 divide-y divide-line overflow-auto" aria-label={lane.title}>
                {lane.items.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">Nobody here.</li>}
                {(full === lane.key ? lane.items : lane.items.slice(0, FIRST)).map((m) => {
                  const d = diffDays(m.dueDate, today);
                  const r = m.lastReminder;
                  return (
                    <li key={m.id} className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDrawer(m.id)}>
                          <Avatar name={m.name} size={32} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{m.name}</span>
                            <span className="block text-xs text-ink-3">{fmtDate(m.dueDate)} · {d < 0 ? `${-d}d late` : d === 0 ? "today" : `in ${d}d`} · <span className="whitespace-nowrap">{pkr(feeDue(m))}</span>{m.credit > 0 && ` left of ${pkr(m.price)}`}</span>
                          </span>
                        </button>
                        {desk && <>
                          <Button size="sm" variant="ghost" disabled={!canWrite || !m.optIn || !m.phone} onClick={() => setRemind([m.id])} aria-label={`Remind ${m.name}`}><MessageCircle size={16} /></Button>
                          <Button size="sm" variant="ghost" disabled={!canWrite} onClick={() => setPay(m.id)} aria-label={`Record payment for ${m.name}`}><Wallet size={16} /></Button>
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

      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
      {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
    </>
  );
}
