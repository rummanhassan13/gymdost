"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { Button } from "./ui";

/** A short form with one action: shows its own error and stops double sending. */
export function AuthForm({ title, sub, button, onSubmit, children, foot }: { title: string; sub?: ReactNode; button: string; onSubmit: (f: FormData) => Promise<void>; children: ReactNode; foot?: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try { await onSubmit(data); } catch (x) {
      setError(x instanceof ApiError ? x.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="text-[26px] font-extrabold leading-tight tracking-[-0.028em]">{title}</h1>
        {sub && <p className="mt-1 text-[15px] text-ink-2">{sub}</p>}
      </div>
      {children}
      {error && <p role="alert" className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue">{error}</p>}
      <Button type="submit" variant="dark" size="lg" className="w-full" disabled={busy}>{busy ? "One moment…" : button}</Button>
      {foot && <div className="text-center text-sm text-ink-2">{foot}</div>}
    </form>
  );
}
