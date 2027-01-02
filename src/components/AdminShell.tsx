"use client";
import { AlertTriangle, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { AdminOverview } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { signOut } from "./AppShell";
import { Logo } from "./Logo";
import { useMe } from "./session";
import { TwoStep } from "./TwoStep";
import { Button, cx, Panel, PanelHead, Toaster } from "./ui";

const NAV: { href: string; label: string; count?: (o: AdminOverview) => number }[] = [
  { href: "/admin", label: "Gyms" },
  { href: "/admin/signups", label: "Sign-ups", count: (o) => o.waitingSignUps },
  { href: "/admin/invoices", label: "Invoices", count: (o) => o.waitingInvoices + o.paymentProblems },
  { href: "/admin/leads", label: "Leads", count: (o) => o.newLeads },
  { href: "/admin/usage", label: "Visits and usage" },
  { href: "/admin/health", label: "Jobs and record", count: (o) => o.health.jobs.filter((j) => j.ok === false).length },
];

function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { data: o } = useApi<AdminOverview>("/api/admin/overview", { refreshInterval: 60_000 });
  return (
    <>
      {o?.health.clockStopped && (
        <div role="alert" className="flex items-start gap-3 bg-overdue px-5 py-3 text-sm text-white">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <p><span className="font-semibold">The clock has stopped.</span> {o.health.lastTick ? `Nothing has run for ${timeAgo(o.health.lastTick).replace(" ago", "")}` : "No job has ever run"}, so reminders, summaries and billing are waiting. Check the scheduled trigger in the Cloudflare gateway. Missed work is made up when it starts again.</p>
        </div>
      )}
      <nav aria-label="Admin" className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-[1240px] gap-1 overflow-x-auto px-4 md:px-8">
          {NAV.map((n) => {
            const on = n.href === "/admin" ? path === "/admin" || path.startsWith("/admin/gyms") : path.startsWith(n.href);
            const c = o && n.count ? n.count(o) : 0;
            return <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={cx("flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-3 text-sm", on ? "border-iron font-medium" : "border-transparent text-ink-2 hover:text-ink")}>{n.label}{c > 0 && <span className="rounded-full bg-marigold px-2 py-px text-[11px] font-semibold text-iron">{c}</span>}</Link>;
          })}
        </div>
      </nav>
      <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-8 md:py-8">{children}</main>
    </>
  );
}

function VisitBar() {
  const me = useMe();
  if (me.role !== "support" || !me.gym) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 bg-marigold-soft px-5 py-2 text-sm text-due" role="status">
      <span>Your visit to {me.gym.name} is still open.</span>
      <Link href="/app" className="font-medium underline">Go back in</Link>
      <button className="font-medium underline" onClick={() => act(() => api.del("/api/admin/visit"), { title: "Visit ended" })}>End visit</button>
    </div>
  );
}

export function AdminShell({ needsTwoStep, children }: { needsTwoStep: boolean; children: ReactNode }) {
  const me = useMe();
  // Stays on the set-up screen until they've seen their recovery codes and move on themselves
  const [locked, setLocked] = useState(needsTwoStep);
  return (
    <div className="min-h-screen bg-chalk">
      <header className="flex items-center gap-4 bg-iron px-5 py-3 text-white">
        <Link href="/admin"><Logo onDark /></Link>
        <span className="text-sm text-white/60">Admin</span>
        <span className="ml-auto hidden text-sm text-white/70 sm:block">{me.user.name}</span>
        {me.gyms.length > 0 && <Link href="/app" className="text-sm text-white/70 hover:text-white">My gym</Link>}
        <button onClick={signOut} className="flex items-center gap-1.5 text-sm text-white/70 hover:text-white"><LogOut size={15} /> Sign out</button>
      </header>
      {locked ? (
        <main className="mx-auto max-w-[640px] px-4 py-10">
          <Panel>
            <PanelHead title="Turn on 2-step login first" sub="This area can see every gym, so a password alone isn't enough." />
            <TwoStep />
            {me.user.totpEnabled && <div className="border-t border-line p-5"><p className="mb-3 text-sm text-ink-2">Saved your recovery codes? Then you&apos;re ready.</p><Button variant="primary" onClick={() => setLocked(false)}>Open the admin area</Button></div>}
          </Panel>
        </main>
      ) : <><VisitBar /><Shell>{children}</Shell></>}
      <Toaster />
    </div>
  );
}

/** A small box that asks for a reason before an admin action. */
export function ReasonForm({ label, hint, button, danger, children, onDone }: { label: string; hint?: string; button: string; danger?: boolean; children?: ReactNode; onDone: (reason: string) => Promise<unknown> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onDone(reason.trim()); setBusy(false); }}>
      {children}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{label}</span>
        <textarea className="h-20 w-full rounded-[10px] border border-edge bg-paper px-3 py-2 text-sm focus:border-iron focus:outline-none" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
        {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
      </label>
      <div className="flex justify-end"><Button type="submit" variant={danger ? "danger" : "dark"} disabled={busy || reason.trim().length < 5}>{busy ? "One moment…" : button}</Button></div>
    </form>
  );
}
