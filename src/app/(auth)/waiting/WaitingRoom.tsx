"use client";
import { useEffect, useState } from "react";
import { signOut } from "@/components/AppShell";
import { AuthTitle } from "@/components/AuthForm";
import { Button, Toaster } from "@/components/ui";
import { useApi } from "@/lib/api";
import { displayPhone } from "@/lib/format";
import type { Me } from "@/lib/types";

/** Looks every half minute whether the account has been opened, and goes in by itself when it has. */
export function WaitingRoom({ initial, days, email }: { initial: Me; days: number; email: string }) {
  const { data, error, reload } = useApi<Me>("/api/me", { fallbackData: initial, refreshInterval: 30_000 });
  const [looked, setLooked] = useState(false);
  const me = data ?? initial, open = !!me.gym, out = error?.status === 401;
  useEffect(() => { if (open) location.replace("/app"); else if (out) location.replace("/login"); }, [open, out]);
  const w = me.waiting ?? initial.waiting!;
  const mail = <a href={`mailto:${email}`} className="font-medium underline">{email}</a>;
  const links = (
    <p className="text-center text-sm text-ink-2 app:text-[15px]"><button type="button" onClick={signOut} className="font-medium underline app:min-h-11">Sign out</button></p>
  );
  if (w.state === "declined")
    return (
      <div className="space-y-4">
        <AuthTitle>{"We haven't opened this account"}</AuthTitle>
        <p className="text-[15px] text-ink-2 app:text-[16px]">We couldn&apos;t open Nafaro for {w.gym}. If you think that&apos;s a mistake, write to us at {mail} and we&apos;ll look at it again.</p>
        {links}
        <Toaster />
      </div>
    );
  return (
    <div className="space-y-5">
      <div>
        <AuthTitle>Thanks, we have your sign-up</AuthTitle>
        <p className="mt-2 text-[15px] text-ink-2 app:text-[16px]">{w.gym} is waiting for our team to activate it. {me.user.phone ? `We may call you on ${displayPhone(me.user.phone)} first.` : ""}</p>
      </div>
      <ul className="space-y-2.5 text-[15px] leading-relaxed text-ink-2 app:text-[16px]">
        {[`Your ${days} free days start when we open your account, so waiting costs you nothing.`, "You can close this page. Sign in again any time with the same phone number and password.", "If you leave it open, your dashboard opens here by itself."].map((t) => (
          <li key={t} className="flex gap-3"><span aria-hidden className="mt-[9px] size-1.5 shrink-0 rounded-full bg-marigold" />{t}</li>
        ))}
      </ul>
      <Button variant="dark" size="lg" className="w-full app:bg-marigold app:text-iron app:hover:bg-[#dda000]" onClick={async () => { await reload(); setLooked(true); }}>Check again</Button>
      {looked && !open && <p role="status" className="text-center text-sm text-ink-2 app:text-[15px]">Not open yet. We&apos;ll get to it as soon as we can.</p>}
      <p className="text-center text-sm text-ink-2 app:text-[15px]">A question? Write to {mail}.</p>
      {links}
      <Toaster />
    </div>
  );
}
