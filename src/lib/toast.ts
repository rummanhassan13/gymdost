"use client";
import { create } from "zustand";

export interface Toast { id: number; title: string; body?: string; tone?: "ok" | "warn" | "info" }
let n = 0;
export const useToasts = create<{ items: Toast[] }>(() => ({ items: [] }));
export const dismissToast = (id: number) => useToasts.setState((s) => ({ items: s.items.filter((t) => t.id !== id) }));
export function toast(t: Omit<Toast, "id">) {
  const id = ++n;
  useToasts.setState((s) => ({ items: [...s.items, { ...t, id }] }));
  setTimeout(() => dismissToast(id), t.tone === "warn" ? 7000 : 4500);
}
