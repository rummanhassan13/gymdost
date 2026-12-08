"use client";

import { Ban, ChevronRight, Inbox, MessageCircle, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { HourChart } from "@/components/HourChart";
import { Bubble, MemberDrawer, RecordPaymentModal, ReminderModal } from "@/components/gym";
import { Avatar, Button, PageHead, Panel, PanelHead, StatusBadge, cx } from "@/components/ui";
import { daysBetween, fmtDate, fmtTime, num, parseDate, pkr, startOfDay, timeAgo } from "@/lib/format";
import { memberStatus } from "@/lib/status";
import { monthNumbers, useStore } from "@/lib/store";

export default function Dashboard() {
  const members = useStore((s) => s.members);
  const payments = useStore((s) => s.payments);
  const plans = useStore((s) => s.plans);
  const checkins = useStore((s) => s.checkins);
  const inbox = useStore((s) => s.inbox);
  const audit = useStore((s) => s.audit);
  const settings = useStore((s) => s.settings);
  const role = useStore((s) => s.role);
  const [payOpen, setPayOpen] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);

  const now = new Date();
  const stats = useMemo(() => {
    const st = members.map((m) => ({ m, s: memberStatus(m, now) }));
    const count = (k: string) => st.filter((x) => x.s === k).length;
    const atRisk = st.filter((x) => (x.s === "active" || x.s === "due_soon") && x.m.visits30 <= 3).length;
    return {
      active: st.filter((x) => ["active", "due_soon", "due_today"].includes(x.s)).length,
      dueWeek: count("due_soon") + count("due_today"),
      dueToday: count("due_today"),
      overdue: count("overdue"),
      paused: st.filter((x) => x.s === "overdue" && !x.m.deviceEnabled).length,
      frozen: count("frozen"),
      atRisk,
      needsAction: st
        .filter((x) => x.s === "due_today" || x.s === "overdue")
        .sort((a, b) => a.m.renewalDate.localeCompare(b.m.renewalDate))
        .map((x) => x.m),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members]);

  const money = useMemo(() => monthNumbers({ members, payments, plans }), [members, payments, plans]);
  const pct = money.expected ? Math.round((money.collected / money.expected) * 100) : 0;

  const today0 = startOfDay(now).getTime();
  const { counts, avg, todayCount } = useMemo(() => {
    const counts = Array(24).fill(0);
    const sum = Array(24).fill(0);
    let todayCount = 0;
    for (const c of checkins) {
      if (c.result !== "allowed") continue;
      const d = new Date(c.at);
      if (d.getTime() >= today0) {
        counts[d.getHours()]++;
        todayCount++;
      } else sum[d.getHours()]++;
    }
    return { counts, avg: sum.map((v) => v / 29), todayCount };
  }, [checkins, today0]);

  const pending = inbox.filter((i) => i.status === "pending");
  const todayPay = payments.filter((p) => p.status === "confirmed" && new Date(p.at).getTime() >= today0);
  const todayCash = todayPay.filter((p) => p.method === "cash").reduce((a, p) => a + p.amount, 0);
  const todayDigital = todayPay.filter((p) => p.method !== "cash").reduce((a, p) => a + p.amount, 0);
  const blockedToday = checkins.filter((c) => c.result === "blocked" && new Date(c.at).getTime() >= today0).length;
  const owner = role === "owner";
  const byId = new Map(members.map((m) => [m.id, m]));
  const price = (id: string) => plans.find((p) => p.id === byId.get(id)?.planId)?.price ?? 0;

  const summary =
    `Aaj ka hisaab — ${settings.gymName}\n` +
    `Renewals due: ${stats.dueToday} · Paid today: ${todayPay.length}\n` +
    `Cash at desk: PKR ${num(todayCash)} · Raast/wallet/bank: PKR ${num(todayDigital)}\n` +
    `Screenshots waiting: ${pending.length}\n` +
    `Overdue: ${stats.overdue} (${stats.paused} door paused)\n` +
    `Check-ins: ${todayCount}` +
    (blockedToday ? ` · turned away: ${blockedToday}` : "");

  return (
    <>
      <PageHead
        title={`Today at ${settings.gymName.split(" ").slice(0, 2).join(" ")}`}
        sub={fmtDate(now.toISOString().slice(0, 10), { weekday: "long", day: "numeric", month: "long" })}
        action={
          <>
            <Button variant="outline" onClick={() => setPayOpen(true)}>
              <Wallet size={16} /> Record cash
            </Button>
            <Link href="/app/inbox">
              <Button variant="dark">
                <Inbox size={16} /> Payment inbox {pending.length > 0 && <span className="rounded-full bg-marigold px-1.5 text-[11px] text-iron">{pending.length}</span>}
              </Button>
            </Link>
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Panel className="p-5 md:p-6">
          <p className="text-sm text-ink-2">Fees collected in {now.toLocaleDateString("en-GB", { month: "long" })}</p>
          {owner ? (
            <>
              <p className="mt-1 font-display text-[44px] font-semibold leading-none tracking-tight md:text-[56px]" style={{ fontFamily: "var(--font-display)" }}>
                {pkr(money.collected)}
              </p>
              <p className="mt-2 text-sm text-ink-2">
                of {pkr(money.expected)} expected this month · {pct}%
              </p>
              <div className="mt-4 h-3 overflow-hidden rounded-full bg-chalk" role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Collected against expected">
                <div className="h-full rounded-full bg-paid" style={{ width: `${pct}%` }} />
              </div>
              <p className="mt-3 text-sm">
                <span className="font-medium">{pkr(money.outstanding)}</span> still to collect from {money.outstandingCount} members whose renewal falls this month.
              </p>
            </>
          ) : (
            <>
              <p className="mt-1 font-display text-[44px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
                {todayPay.length} paid today
              </p>
              <p className="mt-3 text-sm text-ink-3">Revenue totals are visible to the owner and manager only.</p>
            </>
          )}
        </Panel>

        <Panel className={cx("flex flex-col p-5 md:p-6", pending.length > 0 && "border-marigold bg-marigold-soft")}>
          <p className="text-sm text-ink-2">Payment screenshots waiting</p>
          <p className="mt-1 font-display text-[44px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
            {pending.length}
          </p>
          <p className="mt-2 text-sm text-ink-2">
            {pending.length
              ? `${pending.filter((p) => p.flags.length === 0).length} look clean, ${pending.filter((p) => p.flags.length > 0).length} need a closer look. ${owner ? pkr(pending.reduce((a, p) => a + p.receipt.amount, 0)) + " in total." : ""}`
              : "All caught up. New ones arrive as members reply to reminders."}
          </p>
          <Link href="/app/inbox" className="mt-auto pt-4">
            <Button variant="dark" className="w-full">
              Check screenshots
            </Button>
          </Link>
        </Panel>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { label: "Active members", value: stats.active, note: `${stats.frozen} frozen` },
          { label: "Renewals this week", value: stats.dueWeek, note: `${stats.dueToday} due today` },
          { label: "Overdue", value: stats.overdue, note: `${stats.paused} with door paused`, bad: true },
          { label: "Coming less often", value: stats.atRisk, note: "3 or fewer visits in 30 days" },
        ].map((k) => (
          <Panel key={k.label} className="p-4">
            <p className="text-[13px] text-ink-2">{k.label}</p>
            <p className={cx("mt-1 font-display text-[30px] font-semibold leading-none", k.bad && k.value > 0 && "text-overdue")} style={{ fontFamily: "var(--font-display)" }}>
              {k.value}
            </p>
            <p className="mt-1.5 text-xs text-ink-3">{k.note}</p>
          </Panel>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <Panel>
          <PanelHead
            title="Needs a nudge"
            sub="Due today and overdue, oldest first"
            action={
              stats.needsAction.length > 1 && (
                <Button size="sm" variant="wa" onClick={() => setRemind(stats.needsAction.map((m) => m.id))}>
                  <MessageCircle size={15} /> Remind all {stats.needsAction.length}
                </Button>
              )
            }
          />
          <ul className="max-h-[420px] divide-y divide-line overflow-auto">
            {stats.needsAction.map((m) => {
              const d = daysBetween(m.renewalDate, now);
              return (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setDrawer(m.id)}>
                    <Avatar name={m.name} size={34} />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{m.name}</span>
                      <span className="block text-xs text-ink-3">
                        {d === 0 ? "Due today" : `${-d} ${-d === 1 ? "day" : "days"} overdue`} · {pkr(price(m.id))}
                        {!m.deviceEnabled && (
                          <span className="ml-1 inline-flex items-center gap-1 text-overdue">
                            · <Ban size={11} /> door paused
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                  <StatusBadge status={memberStatus(m, now)} />
                  <Button size="sm" variant="ghost" onClick={() => setRemind([m.id])} aria-label={`Remind ${m.name}`}>
                    <MessageCircle size={16} />
                  </Button>
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="space-y-4">
          <Panel>
            <PanelHead title={`${todayCount} check-ins today`} sub={blockedToday ? `${blockedToday} turned away at the door for unpaid fees` : "From the fingerprint device and QR"} />
            <div className="px-4 pb-4 pt-3">
              <HourChart counts={counts} avg={avg} currentHour={now.getHours()} />
            </div>
          </Panel>
          <Panel>
            <PanelHead title="Tonight's WhatsApp to the owner" sub={`Sent at ${settings.dailySummaryTime.replace(":00", "")}:00 to ${settings.ownerName}`} />
            <div className="bg-[#efeae2] p-4">
              <Bubble text={summary} side="in" time="10:00 pm" />
            </div>
          </Panel>
        </div>
      </div>

      <Panel className="mt-4">
        <PanelHead
          title="Audit trail"
          sub="Every payment, reversal and door override, with who did it"
          action={
            <Link href="/app/payments" className="inline-flex items-center gap-1 text-sm text-ink-2 hover:text-ink">
              All payments <ChevronRight size={15} />
            </Link>
          }
        />
        <ul className="divide-y divide-line">
          {audit.slice(0, 7).map((a) => (
            <li key={a.id} className="grid grid-cols-[1fr_auto] gap-x-4 px-5 py-3 text-sm md:grid-cols-[230px_1fr_auto]">
              <span className="font-medium">{a.action}</span>
              <span className="order-3 col-span-2 text-ink-2 md:order-none md:col-span-1">
                {a.detail} <span className="text-ink-3">· {a.actor}</span>
              </span>
              <span className="text-xs text-ink-3" title={new Date(a.at).toLocaleString()}>
                {parseDate(a.at) > new Date(today0) ? fmtTime(a.at) : timeAgo(a.at)}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <RecordPaymentModal open={payOpen} onClose={() => setPayOpen(false)} />
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
    </>
  );
}
