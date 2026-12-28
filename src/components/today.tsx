"use client";
import { useState } from "react";
import { useApi } from "@/lib/api";
import { diffDays } from "@/lib/dates";
import { num, pkr } from "@/lib/format";
import type { Dashboard, NudgeMember, SetupStep } from "@/lib/money";
import { MemberDrawer } from "./gym";
import { ReminderModal } from "./messages";
import { RecordPaymentModal } from "./payments";
import { useCan, useCanDo, useCanWrite, useGym, useMe, useToday } from "./session";

/* What Today is, on a computer and in the phone app. The two screens only draw it. */

export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
/** "22:00" as 10:00 PM. It is already the gym's own time. */
export const clock = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
export const inboxText = ({ pending, clean, flagged, amount }: Dashboard["inbox"]) =>
  pending ? `${num(clean)} ${clean === 1 ? "looks" : "look"} clean, ${num(flagged)} ${flagged === 1 ? "needs" : "need"} a closer look.${amount ? ` ${pkr(amount)} in total.` : ""}` : "All caught up. New ones arrive as members reply to reminders.";
export const lateText = (m: Pick<NudgeMember, "dueDate">, today: string) => { const late = diffDays(today, m.dueDate); return late === 0 ? "Due today" : `${plural(late, "day")} overdue`; };
/** The four figures under the money. */
export const memberFigures = (m: Dashboard["members"]) => [
  { key: "active", label: "Paid-up members", value: num(m.active), note: `${num(m.overdue)} more overdue, ${num(m.frozen)} frozen` },
  { key: "week", label: "Renewals this week", value: num(m.dueWeek), note: `${num(m.dueToday)} due today` },
  { key: "overdue", label: "Overdue", value: num(m.overdue), note: `${num(m.paused)} with door paused`, bad: m.overdue > 0 },
  { key: "quiet", label: "Coming less often", value: m.quiet === null ? "–" : num(m.quiet), note: m.quiet === null ? "Shows after 30 days of check-ins" : "3 or fewer visits in 30 days" },
];

export const SETUP: Record<SetupStep["key"], { title: string; body: string; href: string; go: string }> = {
  raast: { title: "Add your Raast ID", body: "It goes into every fee message, so members know where to pay.", href: "/app/settings?open=fees", go: "Open Settings" },
  plans: { title: "Set your plans and prices", body: "We started you with one monthly plan at PKR 5,000.", href: "/app/settings?open=plans", go: "Open Settings" },
  members: { title: "Bring in your members", body: "Import your register as a CSV file from Excel or Google Sheets, or add them one by one.", href: "/app/import", go: "Import members" },
  door: { title: "Connect the door", body: "Ticks itself when your fingerprint machine first calls in.", href: "/app/attendance", go: "Open Door & check-ins" },
  qr: { title: "Print the check-in QR code", body: "Ticks itself when the first member checks in with it.", href: "/app/attendance", go: "Open Door & check-ins" },
};

export function useTodayScreen() {
  const me = useMe(), gym = useGym(), today = useToday();
  const canPay = useCanDo("payments"), canWrite = useCanWrite(), boss = useCan("override");
  const { data: d, error, reload } = useApi<Dashboard>(me.role === "trainer" ? null : "/api/dashboard", { refreshInterval: 60_000 });
  const [payOpen, setPayOpen] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);
  const canMessage = d?.nudge.rows.filter((m) => m.canMessage && m.owed > 0).map((m) => m.id) ?? [];
  return {
    me, gym, today, canPay, canWrite, boss, d, error, reload,
    pct: d?.money?.expected ? Math.round((d.money.collected / d.money.expected) * 100) : 0,
    empty: !!d && d.members.active + d.members.overdue + d.members.frozen === 0,
    /** Who the "Remind all" button is for, and what it says */
    canMessage, remindLabel: `Remind ${d && d.nudge.rows.length === canMessage.length && d.nudge.total === canMessage.length ? "all " : ""}${canMessage.length}`,
    record: () => setPayOpen(true), openMember: (id: string) => setDrawer(id), remind: (ids: string[]) => setRemind(ids),
    windows: (
      <>
        <RecordPaymentModal open={payOpen} onClose={() => setPayOpen(false)} />
        <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
        {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
      </>
    ),
  };
}
