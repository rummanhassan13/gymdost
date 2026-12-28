"use client";
import { useCallback, useState } from "react";
import { act, api } from "@/lib/api";

/** What the server said about somebody who was checked in at the desk. */
export interface DeskAnswer { id: string; ok: boolean; name: string; reason: string | null; at: string; repeat: boolean }

/** Opens the door for 24 hours for somebody who was turned away. Only for people who may (`useCanDo("override")`). */
export function useLetIn() {
  const [busy, setBusy] = useState(false);
  const letIn = useCallback(async (id: string, name: string | null) => {
    setBusy(true);
    const r = await act(() => api.post(`/api/members/${id}/action`, { action: "override", reason: "Turned away at the door" }), { title: `Door open for ${name} for 24 hours` });
    setBusy(false);
    return !!r;
  }, []);
  return { letIn, busy };
}

/** Checking in at the desk: the attendance page and the yellow button's sheet share this. */
export function useDeskCheckIn() {
  const [last, setLast] = useState<DeskAnswer | null>(null);
  const [checking, setChecking] = useState(false);
  const door = useLetIn();
  const checkIn = useCallback(async (id: string) => {
    setChecking(true);
    const r = await act(() => api.post<Omit<DeskAnswer, "id">>("/api/checkins", { memberId: id }));
    setChecking(false);
    if (!r) return null;
    const answer = { id, ...r };
    setLast(answer);
    return answer;
  }, []);
  /** Opens the door and notes that they came in. */
  const letIn = async (a: DeskAnswer) => ((await door.letIn(a.id, a.name)) ? checkIn(a.id) : null);
  return { last, clear: () => setLast(null), checkIn, letIn, busy: checking || door.busy };
}
