"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "@/lib/api";
import { Button, cx } from "./ui";

/** The main button: charcoal on the white card, yellow on the phone's dark screen */
const AUTH_MAIN = "w-full app:rounded-[14px] app:bg-marigold app:font-semibold app:text-iron app:hover:bg-[#dda000]";

/** The title of a sign-in screen. On a phone it is bigger and ends in the yellow full stop. */
export const AuthTitle = ({ children, className }: { children: string; className?: string }) => (
  <h1 className={cx("text-[26px] app:text-balance app:text-[33px] app:font-extrabold app:leading-[1.06] app:tracking-[-0.03em]", className ?? "font-extrabold leading-tight tracking-[-0.028em]")}>{children}{!/[.?!]$/.test(children) && <span aria-hidden className="hidden text-marigold app:inline">.</span>}</h1>
);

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
    <form onSubmit={submit} className="space-y-4 app:space-y-5">
      <div>
        <AuthTitle>{title}</AuthTitle>
        {sub && <p className="mt-1 text-[15px] text-ink-2 app:mt-2 app:text-[16px]">{sub}</p>}
      </div>
      {children}
      {error && <p role="alert" className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue app:rounded-[12px] app:px-4 app:py-3 app:text-[15px]">{error}</p>}
      <Button type="submit" variant="dark" size="lg" className={AUTH_MAIN} disabled={busy}>{busy ? "One moment…" : button}</Button>
      {foot && <div className="text-center text-sm text-ink-2 app:text-[15px] app:[&_a]:inline-flex app:[&_a]:min-h-11 app:[&_a]:items-center">{foot}</div>}
    </form>
  );
}
