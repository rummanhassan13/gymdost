"use client";

import { Ban, CheckCheck, Clock, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MemberDrawer, RecordPaymentModal, ReminderModal } from "@/components/gym";
import { Avatar, Button, PageHead, Panel, cx } from "@/components/ui";
import { addDays, daysBetween, fmtDate, isoDate, pkr, timeAgo } from "@/lib/format";
import { memberStatus } from "@/lib/status";
import { useStore } from "@/lib/store";
import { TEMPLATE_LABEL } from "@/lib/templates";
import type { Member, MessageLog } from "@/lib/types";

export default function RenewalsPage() {
  const members = useStore((s) => s.members);
  const plans = useStore((s) => s.plans);
  const messages = useStore((s) => s.messages);
  const settings = useStore((s) => s.settings);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);
  const [pay, setPay] = useState<string | null>(null);

  const lastMsg = useMemo(() => {
    const map = new Map<string, MessageLog>();
    for (const msg of messages) if (msg.template !== "confirmed" && !map.has(msg.memberId)) map.set(msg.memberId, msg);
    return map;
  }, [messages]);

  const lanes = useMemo(() => {
    const now = new Date();
    const by = (fn: (m: Member) => boolean) => members.filter(fn).sort((a, b) => a.renewalDate.localeCompare(b.renewalDate));
    return [
      { key: "overdue", title: "Overdue", sub: `Door pauses after ${settings.graceDays} days`, items: by((m) => memberStatus(m, now) === "overdue"), tone: "bad" as const },
      { key: "today", title: "Due today", sub: "Reminder goes out at 10 am", items: by((m) => memberStatus(m, now) === "due_today"), tone: "today" as const },
      { key: "week", title: "Next 7 days", sub: `First reminder ${settings.rules.daysBefore} days before`, items: by((m) => memberStatus(m, now) === "due_soon"), tone: "soon" as const },
    ];
  }, [members, settings]);

  const tomorrow = isoDate(addDays(new Date(), 1));
  const scheduledTomorrow = members.filter((m) => {
    const d = daysBetween(m.renewalDate, new Date(tomorrow));
    return m.optIn && memberStatus(m) !== "frozen" && (d === settings.rules.daysBefore || (settings.rules.onDay && d === 0) || d === -settings.rules.daysAfter);
  }).length;
  const price = (m: Member) => plans.find((p) => p.id === m.planId)!.price;

  return (
    <>
      <PageHead
        title="Renewals"
        sub={
          <>
            Automatic WhatsApp reminders go out {settings.rules.daysBefore} days before, on the day, and {settings.rules.daysAfter} days after a renewal date.{" "}
            <Link href="/app/whatsapp" className="underline">
              Change the schedule
            </Link>
          </>
        }
      />

      <Panel className="mb-4 flex flex-wrap items-center gap-4 px-5 py-4">
        <Clock size={20} className="text-ink-3" />
        <p className="flex-1 text-sm">
          <span className="font-medium">{scheduledTomorrow} reminders</span> are scheduled for tomorrow at 10:00 am,{" "}
          {settings.waMode === "click" ? "ready for staff to send from the gym phone" : `from ${settings.waMode === "own" ? "your gym's number" : "the GymDost shared number"}`}.
        </p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-3">
        {lanes.map((lane) => (
          <Panel key={lane.key} className="flex flex-col overflow-hidden">
            <div className={cx("flex items-center justify-between gap-3 border-b px-5 py-4", lane.tone === "bad" ? "border-overdue/20 bg-overdue-soft" : lane.tone === "today" ? "border-marigold/40 bg-marigold-soft" : "border-line")}>
              <div>
                <h2 className="text-[17px] font-semibold">
                  {lane.title} <span className="text-ink-3">{lane.items.length}</span>
                </h2>
                <p className="text-xs text-ink-2">
                  {lane.sub} · {pkr(lane.items.reduce((a, m) => a + price(m), 0))}
                </p>
              </div>
              {lane.items.length > 0 && (
                <Button size="sm" variant="wa" onClick={() => setRemind(lane.items.map((m) => m.id))}>
                  <MessageCircle size={15} /> Remind all
                </Button>
              )}
            </div>
            <ul className="max-h-[62vh] flex-1 divide-y divide-line overflow-auto">
              {lane.items.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">Nobody here.</li>}
              {lane.items.map((m) => {
                const msg = lastMsg.get(m.id);
                const d = daysBetween(m.renewalDate);
                return (
                  <li key={m.id} className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDrawer(m.id)}>
                        <Avatar name={m.name} size={32} />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{m.name}</span>
                          <span className="block text-xs text-ink-3">
                            {fmtDate(m.renewalDate)} · {d < 0 ? `${-d}d late` : d === 0 ? "today" : `in ${d}d`} · {pkr(price(m))}
                          </span>
                        </span>
                      </button>
                      <Button size="sm" variant="ghost" onClick={() => setRemind([m.id])} aria-label={`Remind ${m.name}`}>
                        <MessageCircle size={16} />
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setPay(m.id)} aria-label={`Record payment for ${m.name}`}>
                        <Wallet size={16} />
                      </Button>
                    </div>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-2 pl-11 text-xs text-ink-3">
                      {msg ? (
                        <>
                          <span className="inline-flex items-center gap-1">
                            {(msg.status === "read" || msg.status === "replied") && <CheckCheck size={13} className="text-[#2f8fd8]" />}
                            {TEMPLATE_LABEL[msg.template]} {msg.status === "opened" ? "opened in WhatsApp" : msg.status} {timeAgo(msg.at)}
                          </span>
                        </>
                      ) : (
                        <span>No reminder yet</span>
                      )}
                      {!m.optIn && <span className="text-overdue">· no WhatsApp opt-in</span>}
                      {!m.deviceEnabled && (
                        <span className="inline-flex items-center gap-1 text-overdue">
                          · <Ban size={11} /> door paused
                        </span>
                      )}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Panel>
        ))}
      </div>

      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
      {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
    </>
  );
}
