"use client";
import { useCallback, useMemo, useState } from "react";
import { useCan, useCanWrite, useMe, useToday } from "@/components/session";
import { useApi } from "@/lib/api";
import { comingLess, matchesMember } from "@/lib/members";
import type { Member, Plan } from "@/lib/types";

export type Filter = "all" | "due" | "overdue" | "frozen" | "lapsed" | "risk" | "left";
export const PAGE = 100;

/** The member list as both screens need it: who is in which group, what was searched, who is chosen, what is open. */
export function useMembers() {
  const trainer = useMe().role === "trainer";
  const today = useToday();
  const desk = useCan("members");
  const canWrite = useCanWrite();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [plan, setPlan] = useState("all");
  const [drawer, setDrawer] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selecting, setSelecting] = useState(false); // phone only: the tick boxes are out
  const [remind, setRemind] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pay, setPay] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const left = filter === "left";
  const { data: current, error, reload } = useApi<Member[]>("/api/members");
  // People who left are only fetched when someone looks for them.
  const { data: everyone, error: leftError, reload: reloadLeft } = useApi<Member[]>(left ? "/api/members?archived=1" : null);
  const { data: plans } = useApi<Plan[]>(trainer ? null : "/api/plans");

  const groups = useMemo(() => {
    const all = current ?? [];
    return {
      all,
      due: all.filter((m) => m.status === "due_today" || m.status === "due_soon"),
      overdue: all.filter((m) => m.status === "overdue"),
      frozen: all.filter((m) => m.status === "frozen"),
      lapsed: all.filter((m) => m.status === "lapsed"),
      risk: all.filter((m) => comingLess(m, today)),
    };
  }, [current, today]);
  const source = left ? everyone?.filter((m) => m.status === "archived") : current && groups[filter as keyof typeof groups];
  const failed = left ? leftError : error;

  const rows = useMemo(() => (source ?? [])
    .filter((m) => matchesMember(m, q) && (plan === "all" || m.planId === plan))
    // Soonest fee first; lapsed members at the bottom so the list starts with people who still train here
    .sort((a, b) => trainer ? a.name.localeCompare(b.name) : Number(a.status === "lapsed") - Number(b.status === "lapsed") || a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name)),
    [source, q, plan, trainer]);
  const pick = <T,>(set: (v: T) => void) => (v: T) => { set(v); setShown(PAGE); };

  const toggle = useCallback((id: string) => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }), []);
  const allSelected = rows.length > 0 && rows.every((m) => selected.has(m.id));
  return {
    trainer, today, desk, canWrite, plans, groups, current, source, failed, rows, left, shown, showMore: () => setShown((n) => n + PAGE * 2), reload: left ? reloadLeft : reload,
    q, setQ: pick(setQ), filter, setFilter: pick(setFilter), plan, setPlan: pick(setPlan),
    drawer, setDrawer, remind, setRemind, adding, setAdding, pay, setPay,
    canSelect: desk && canWrite && !left, selecting, setSelecting, selected, toggle, allSelected,
    selectAll: () => setSelected(allSelected ? new Set() : new Set(rows.map((m) => m.id))), clear: () => { setSelected(new Set()); setSelecting(false); },
    chosen: groups.all.filter((m) => selected.has(m.id)).map((m) => m.id), // drops anyone who has left meanwhile
    /** When the list is empty: the words for it */
    nothing: q || plan !== "all" ? { title: "No members match", body: left ? "Try a different search." : "Try a different search or filter.", offer: !left && !trainer && q ? "left" as const : null }
      : trainer ? { title: "No clients yet", body: "When the front desk makes you someone's trainer, they show up here.", offer: null }
      : left ? { title: "Nobody has left", body: "Members you mark as left are kept here, with their history.", offer: null }
      : filter !== "all" ? { title: "Nobody here", body: "No members are in this group right now.", offer: null }
      : { title: "No members yet", body: "Add your first member, or bring in your whole list from a spreadsheet under Import members.", offer: desk ? "add" as const : null },
  };
}
export type MembersList = ReturnType<typeof useMembers>;
