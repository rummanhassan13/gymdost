"use client";
import { useEffect, useState } from "react";
import { useApi } from "@/lib/api";
import { addMonths } from "@/lib/dates";
import { fmtDate } from "@/lib/format";
import type { AuditPage, Ledger, LedgerRow } from "@/lib/money";
import { useCan, useCanDo, useMe, useToday } from "./session";

/* The ledger and the audit trail: what is being looked at, and who may see what. Shared by the wide page and the phone's. */

/** Waits until typing stops, so every letter isn't a new search. */
export function useSettled(v: string, ms = 300) {
  const [s, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return s;
}
export const monthName = (m: string) => fmtDate(`${m}-01`, { month: "long", year: "numeric" });

export const useSeesTotals = () => { const me = useMe(); return useCan("totals") || me.role === "support"; };

export function useLedger() {
  const today = useToday();
  const totals = useSeesTotals(), canExport = useCan("totals"), canReverse = useCanDo("reverse");
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [day, setDay] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [staff, setStaff] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [back, setBack] = useState<LedgerRow | null>(null);
  const query = useSettled(q.trim());
  const params = new URLSearchParams({ month, page: String(page) });
  for (const [k, v] of Object.entries({ day, q: query, method, staff, status })) if (v) params.set(k, v);
  const { data, error, loading, reload } = useApi<Ledger>(`/api/payments?${params}`);
  /** Any other choice starts again at the first page. */
  const pick = (fn: () => void) => { fn(); setPage(1); };
  return {
    today, thisMonth, totals, canExport, canReverse, month, day, q, method, staff, status, data, error, loading, reload, setPage, drawer, setDrawer, back, setBack,
    move: (n: number) => pick(() => { setMonth(addMonths(`${month}-01`, n).slice(0, 7)); setDay(null); setStaff(""); }),
    /** A month, or "all". */
    showMonth: (m: string) => pick(() => { setMonth(m); setDay(null); setStaff(""); }),
    showDay: (d: string | null) => pick(() => { if (d) setMonth(d.slice(0, 7)); setDay(d); }),
    setQ: (v: string) => pick(() => setQ(v)), setMethod: (v: string) => pick(() => setMethod(v)), setStaff: (v: string) => pick(() => setStaff(v)), setStatus: (v: string) => pick(() => setStatus(v)),
    /** Looking at some of the payments only, so a total next to them would mislead. */
    narrowed: !!(query || method || staff || status), filtered: !!(query || method || staff || status || day),
    period: day ? fmtDate(day, { weekday: "short", day: "numeric", month: "long" }) : month === "all" ? "All months" : monthName(month),
    exportHref: `/api/export/payments${month === "all" ? "" : `?month=${month}`}`,
  };
}
export type LedgerState = ReturnType<typeof useLedger>;

export function useAudit() {
  const [q, setQ] = useState("");
  const [trail, setTrail] = useState<number[]>([]); // where each newer page started
  const query = useSettled(q.trim());
  const before = trail.at(-1);
  const params = new URLSearchParams();
  if (before) params.set("before", String(before));
  if (query) params.set("q", query);
  const { data, error, reload } = useApi<AuditPage>(`/api/audit?${params}`);
  return {
    q, setQ: (v: string) => { setQ(v); setTrail([]); }, data, error, reload,
    newer: trail.length ? () => setTrail(trail.slice(0, -1)) : null, older: data?.next ? () => setTrail([...trail, data.next!]) : null,
  };
}
