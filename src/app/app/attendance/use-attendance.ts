"use client";
import { useState } from "react";
import { useCanWrite, useMe, useToday } from "@/components/session";
import { useApi } from "@/lib/api";
import type { AttendanceDay } from "@/lib/door";

const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

/** One day at the door, as both screens need it. Today keeps itself fresh. */
export function useAttendance() {
  const trainer = useMe().role === "trainer", canWrite = useCanWrite();
  const today = useToday();
  const [date, setDate] = useState<string | null>(null);
  const [show, setShow] = useState<"all" | "blocked">("all");
  const [limit, setLimit] = useState(100);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const day = date ?? today, live = day === today;
  const { data, error, loading, reload } = useApi<AttendanceDay>(`/api/checkins?show=${show}&limit=${limit}${live ? "" : `&date=${day}`}`, { refreshInterval: live ? 8000 : 0 });
  const n = data?.counts;
  const peak = n && Math.max(...n.hours) > 0 ? n.hours.indexOf(Math.max(...n.hours)) : null;
  return {
    trainer, today, day, live, show, setShow, limit, drawer, setDrawer, pay, setPay, data, error, loading, reload, n,
    canCheckIn: !trainer && canWrite,
    setDay: (d: string) => setDate(d && d < today ? d : null),
    more: () => setLimit((l) => Math.min(1000, l + 200)),
    figures: [["People in", n?.people], ["Turned away", n?.blocked], ["Unknown scans", n?.unknown], ["Busiest hour", peak === null ? "–" : hour(peak)]] as const,
  };
}
export type Attendance = ReturnType<typeof useAttendance>;
