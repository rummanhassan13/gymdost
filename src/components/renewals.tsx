"use client";
import { useMemo, useState } from "react";
import { useApi } from "@/lib/api";
import { addDays } from "@/lib/dates";
import { feeDue, nDays, remindedOn } from "@/lib/members";
import type { Gym, Member } from "@/lib/types";
import { MemberDrawer } from "./gym";
import { ReminderModal } from "./messages";
import { RecordPaymentModal } from "./payments";
import { useCan, useCanWrite, useGym, useToday } from "./session";

/* Who has to renew, for the wide screen and the phone app. */

/** "10:00" as people say it, whatever zone the browser is in. */
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

function schedule(g: Gym) {
  const parts = [g.remindDaysBefore > 0 && `${nDays(g.remindDaysBefore)} before`, g.remindOnDay && "on the day", g.remindDaysAfter > 0 && `${nDays(g.remindDaysAfter)} after`].filter(Boolean) as string[];
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
}

export const owedBy = (list: Member[]) => list.reduce((a, m) => a + feeDue(m), 0);

export function useRenewals() {
  const gym = useGym();
  const today = useToday();
  const desk = useCan("payments"), owner = useCan("admin");
  const canWrite = useCanWrite();
  const { data: members, error, reload } = useApi<Member[]>("/api/members");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [remind, setRemind] = useState<string[] | null>(null);
  const [pay, setPay] = useState<string | null>(null);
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

  return {
    gym, today, desk, owner, canWrite, members, error, reload, when, auto, lanes, scheduled,
    openMember: (id: string) => setDrawer(id), remind: (ids: string[]) => setRemind(ids), record: (id: string) => setPay(id),
    windows: (
      <>
        <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
        {remind && <ReminderModal open onClose={() => setRemind(null)} memberIds={remind} />}
        {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
      </>
    ),
  };
}
