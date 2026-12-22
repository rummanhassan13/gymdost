"use client";
import { Ban, Check, ChevronRight, Circle, Inbox, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { HourChart } from "@/components/HourChart";
import { ReminderModal } from "@/components/messages";
import { RecordPaymentModal } from "@/components/payments";
import { useCan, useCanWrite, useGym, useMe, useToday } from "@/components/session";
import { Avatar, Button, cx, Empty, PageHead, Panel, PanelHead, StatusBadge } from "@/components/ui";
import { useApi } from "@/lib/api";
import { diffDays, todayIn } from "@/lib/dates";
import { fmtDate, fmtTime, num, pkr } from "@/lib/format";
import type { Dashboard, SetupStep } from "@/lib/money";
import type { Approval } from "@/lib/types";

const big = { fontFamily: "var(--font-display)" };
const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
const linkButton = "inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-iron px-4 text-sm font-medium text-white hover:bg-iron-2";

const SETUP: Record<SetupStep["key"], { title: string; body: string; href: string; go: string }> = {
  raast: { title: "Add your Raast ID", body: "It goes into every fee message, so members know where to pay.", href: "/app/settings", go: "Open Settings" },
  plans: { title: "Set your plans and prices", body: "We started you with one monthly plan at PKR 5,000.", href: "/app/settings", go: "Open Settings" },
  members: { title: "Bring in your members", body: "Import your register from Excel, or add them one by one.", href: "/app/import", go: "Import members" },
  door: { title: "Connect the door", body: "Ticks itself when your fingerprint machine first calls in.", href: "/app/attendance", go: "Open Door & check-ins" },
  qr: { title: "Print the check-in QR code", body: "Ticks itself when the first member checks in with it.", href: "/app/attendance", go: "Open Door & check-ins" },
};
function Setup({ steps }: { steps: SetupStep[] }) {
  return (
    <Panel className="mb-4">
      <PanelHead title="Getting started" sub={`${steps.filter((s) => s.done).length} of ${steps.length} done`} />
      <ol className="divide-y divide-line">
        {steps.map((s) => (
          <li key={s.key} className="flex items-center gap-3 px-5 py-3 text-sm">
            {s.done ? <Check size={18} className="shrink-0 text-paid" aria-label="Done" /> : <Circle size={18} className="shrink-0 text-line-strong" aria-label="To do" />}
            <span className="min-w-0 flex-1"><span className={cx("font-medium", s.done && "text-ink-3 line-through")}>{SETUP[s.key].title}</span>{!s.done && <span className="block text-ink-3">{SETUP[s.key].body}</span>}</span>
            {!s.done && <Link href={SETUP[s.key].href} className="whitespace-nowrap text-ink-2 underline hover:text-ink">{SETUP[s.key].go}</Link>}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

const asks = (a: Approval) =>
  a.kind === "accept_short" ? `Accept ${pkr(a.payload.amount ?? 0)} as the full fee` : a.kind === "override" ? "Open the door for 24 hours" : `${a.kind === "freeze" ? "Freeze for" : "Extend by"} ${plural(a.payload.days ?? 0, "day")}`;

export default function TodayPage() {
  const me = useMe(), gym = useGym(), today = useToday();
  const canPay = useCan("payments") && useCanWrite(), canWrite = useCanWrite(), boss = useCan("override");
  const { data: d, error, reload } = useApi<Dashboard>(me.role === "trainer" ? null : "/api/dashboard", { refreshInterval: 60_000 });
  const [payOpen, setPayOpen] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);

  if (me.role === "trainer") return <Panel><Empty title="Your clients are under Members" action={<Link href="/app/members" className={linkButton}>Open Members</Link>} /></Panel>;
  const head = (
    <PageHead title={`Today at ${gym.name}`} sub={fmtDate(today, { weekday: "long", day: "numeric", month: "long" })}
      action={canPay && (
        <>
          <Button onClick={() => setPayOpen(true)}><Wallet size={16} /> Record payment</Button>
          <Link href="/app/inbox" className={linkButton}><Inbox size={16} /> Payment inbox {!!d?.inbox.pending && <span className="rounded-full bg-marigold px-1.5 text-[11px] text-iron">{d.inbox.pending}</span>}</Link>
        </>
      )} />
  );
  if (!d) return <>{head}{error ? <Panel><Empty title="Today's numbers couldn't be loaded" body={error.message} action={<Button onClick={() => reload()}>Try again</Button>} /></Panel> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>}</>;

  const pct = d.money?.expected ? Math.round((d.money.collected / d.money.expected) * 100) : 0;
  const canMessage = d.nudge.rows.filter((m) => m.canMessage && m.owed > 0).map((m) => m.id);
  const empty = d.members.active + d.members.overdue + d.members.frozen === 0;
  return (
    <>
      {head}
      {error && <p className="mb-4 rounded-[10px] bg-due-soft px-4 py-2.5 text-sm text-due" role="status">These numbers may be old. {error.message}</p>}
      {d.setup && <Setup steps={d.setup} />}

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Panel className="p-5 md:p-6">
          <p className="text-sm text-ink-2">{d.money ? `Fees collected in ${fmtDate(today, { month: "long" })}` : "Payments today"}</p>
          {d.money ? (
            <>
              <p className="mt-1 text-[38px] font-semibold leading-none tracking-tight md:text-[56px]" style={big}>{pkr(d.money.collected)}</p>
              {d.money.expected > 0 ? (
                <>
                  <p className="mt-2 text-sm text-ink-2">of {pkr(d.money.expected)} expected this month · {pct}%</p>
                  <div className="mt-4 h-3 overflow-hidden rounded-full bg-chalk" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Collected against expected"><div className="h-full rounded-full bg-paid" style={{ width: `${pct}%` }} /></div>
                  <p className="mt-3 text-sm">{d.money.outstanding > 0 ? <><span className="font-medium">{pkr(d.money.outstanding)}</span> still to collect from {plural(d.money.outstandingCount, "member")} by the end of the month.</> : "Everyone due this month has paid."}</p>
                </>
              ) : <p className="mt-3 text-sm text-ink-3">Nothing is due this month yet.</p>}
            </>
          ) : (
            <>
              <p className="mt-1 text-[44px] font-semibold leading-none" style={big}>{plural(d.paidToday, "payment")}</p>
              <p className="mt-3 text-sm text-ink-3">Totals are for the owner and manager.</p>
            </>
          )}
        </Panel>
        <Panel className={cx("flex flex-col p-5 md:p-6", d.inbox.pending > 0 && "border-marigold bg-marigold-soft")}>
          <p className="text-sm text-ink-2">Payment screenshots waiting</p>
          <p className="mt-1 text-[44px] font-semibold leading-none" style={big}>{num(d.inbox.pending)}</p>
          <p className="mt-2 text-sm text-ink-2">
            {d.inbox.pending ? `${num(d.inbox.clean)} look clean, ${num(d.inbox.flagged)} need a closer look.${d.inbox.amount ? ` ${pkr(d.inbox.amount)} in total.` : ""}` : "All caught up. New ones arrive as members reply to reminders."}
          </p>
          <div className="mt-auto pt-4"><Link href="/app/inbox" className={cx(linkButton, "w-full")}>Check screenshots</Link></div>
        </Panel>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Active members", value: num(d.members.active), note: `${num(d.members.frozen)} frozen` },
          { label: "Renewals this week", value: num(d.members.dueWeek), note: `${num(d.members.dueToday)} due today` },
          { label: "Overdue", value: num(d.members.overdue), note: `${num(d.members.paused)} with door paused`, bad: d.members.overdue > 0 },
          { label: "Coming less often", value: d.members.quiet === null ? "–" : num(d.members.quiet), note: d.members.quiet === null ? "Shows after 30 days of check-ins" : "3 or fewer visits in 30 days" },
        ].map((k) => (
          <Panel key={k.label} className="p-4">
            <p className="text-[13px] text-ink-2">{k.label}</p>
            <p className={cx("mt-1 text-[30px] font-semibold leading-none", k.bad && "text-overdue")} style={big}>{k.value}</p>
            <p className="mt-1.5 text-xs text-ink-3">{k.note}</p>
          </Panel>
        ))}
      </div>

      {d.requests.length > 0 && (
        <Panel className="mt-4 border-marigold">
          <PanelHead title="Open requests" sub={boss ? "Your staff are waiting for an answer" : "Waiting for the owner or manager"} action={<Link href="/app/approvals" className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-ink-2 hover:text-ink">{boss ? "Answer" : "See all"} <ChevronRight size={15} /></Link>} />
          <ul className="divide-y divide-line">
            {d.requests.map((a) => <li key={a.id} className="px-5 py-3 text-sm"><span className="font-medium">{asks(a)}</span> · {a.memberName}<span className="block text-ink-3">{a.requestedName}{a.reason && `: ${a.reason}`}</span></li>)}
          </ul>
        </Panel>
      )}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Panel className="min-w-0">
          <PanelHead title="Needs a nudge" sub="Due today and overdue, oldest first"
            action={canWrite && canMessage.length > 1 && <Button size="sm" variant="wa" onClick={() => setRemind(canMessage)}><MessageCircle size={15} /> Remind {d.nudge.rows.length === canMessage.length && d.nudge.total === canMessage.length ? "all " : ""}{canMessage.length}</Button>} />
          {d.nudge.rows.length === 0 ? <Empty title={empty ? "No members yet" : "Nobody is late"} body={empty ? "Once members are in, anyone whose fee is due shows here." : "Everyone's fee is up to date today."} /> : (
            <ul className="max-h-[520px] divide-y divide-line overflow-auto">
              {d.nudge.rows.map((m) => {
                const late = diffDays(today, m.dueDate);
                return (
                  <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                    <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDrawer(m.id)}>
                      <Avatar name={m.name} size={34} />
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{m.name}</span>
                        <span className="block text-xs text-ink-3">
                          {late === 0 ? "Due today" : `${plural(late, "day")} overdue`} · {pkr(m.owed)}
                          {!m.access && <span className="ml-1 inline-flex items-center gap-1 text-overdue">· <Ban size={11} /> door paused</span>}
                          {m.lastReminder && <span> · reminded {fmtDate(m.lastReminder.at)}</span>}
                        </span>
                      </span>
                    </button>
                    <span className="hidden sm:block"><StatusBadge status={m.status} /></span>
                    {canWrite && m.canMessage && m.owed > 0 && <Button size="sm" variant="ghost" onClick={() => setRemind([m.id])} aria-label={`Remind ${m.name}`}><MessageCircle size={16} /></Button>}
                  </li>
                );
              })}
            </ul>
          )}
          {d.nudge.total > d.nudge.rows.length && <p className="border-t border-line px-5 py-3 text-sm"><Link href="/app/renewals" className="underline">See all {num(d.nudge.total)} under Renewals</Link></p>}
        </Panel>

        <div className="min-w-0 space-y-4">
          <Panel>
            <PanelHead title={`${plural(d.checkins.today, "check-in")} today`} sub={d.checkins.blocked ? `${num(d.checkins.blocked)} turned away at the door` : "From the door machine, QR code and desk"} />
            <div className="px-4 pb-4 pt-3"><HourChart counts={d.checkins.counts} avg={d.checkins.usual} currentHour={d.checkins.hour} /></div>
          </Panel>
          {d.summary && (
            <Panel>
              <PanelHead title="Tonight's summary" sub={d.summary.on ? `Ready to send to the owner on WhatsApp at ${clock(d.summary.time)}` : "Turned off. You can turn it on in Settings."} />
              <div className="bg-[#efeae2] p-4"><p className="max-w-[88%] whitespace-pre-line rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-[14px] leading-relaxed">{d.summary.text}</p></div>
            </Panel>
          )}
        </div>
      </div>

      {d.audit && (
        <Panel className="mt-4">
          <PanelHead title="Audit trail" sub="Every payment, reversal and door override, with who did it" action={<Link href="/app/payments" className="inline-flex items-center gap-1 whitespace-nowrap text-sm text-ink-2 hover:text-ink">All payments <ChevronRight size={15} /></Link>} />
          <ul className="divide-y divide-line">
            {d.audit.map((a) => (
              <li key={a.id} className="grid grid-cols-[1fr_auto] gap-x-4 px-5 py-3 text-sm md:grid-cols-[230px_1fr_auto]">
                <span className="font-medium">{a.action}</span>
                <span className="order-3 col-span-2 min-w-0 break-words text-ink-2 md:order-none md:col-span-1">{a.detail} <span className="text-ink-3">· {a.actor}</span></span>
                <span className="text-xs text-ink-3">{todayIn(gym.timezone, new Date(a.at)) === today ? fmtTime(a.at) : fmtDate(a.at)}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <RecordPaymentModal open={payOpen} onClose={() => setPayOpen(false)} />
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
    </>
  );
}
/** "22:00" as 10:00 PM. It is already the gym's own time. */
const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
