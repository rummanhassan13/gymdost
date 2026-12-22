"use client";

import {
  BadgeCheck, CalendarClock, CreditCard, DoorOpen, FileUp, Inbox, LayoutDashboard, LogOut, Menu, MessageCircle, ReceiptText, Settings, UserRound, Users, X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { act, api } from "@/lib/api";
import { diffDays, todayIn } from "@/lib/dates";
import { ROLE_LABEL, type Me, type Role } from "@/lib/types";
import { Logo } from "./Logo";
import { useMe } from "./session";
import { Toaster, cx } from "./ui";

const ALL = ["owner", "manager", "receptionist", "trainer", "support"] as const;
const DESK = ["owner", "manager", "receptionist", "support"] as const;
type Item = { href: string; label: string; icon: typeof Users; roles: readonly (Role | "support")[]; count?: (m: Me) => number };
const NAV: Item[] = [
  { href: "/app", label: "Today", icon: LayoutDashboard, roles: DESK },
  { href: "/app/inbox", label: "Payment inbox", icon: Inbox, roles: DESK, count: (m) => m.pendingInbox },
  { href: "/app/renewals", label: "Renewals", icon: CalendarClock, roles: DESK },
  { href: "/app/members", label: "Members", icon: Users, roles: ALL },
  { href: "/app/payments", label: "Payments", icon: ReceiptText, roles: DESK },
  { href: "/app/approvals", label: "Requests", icon: BadgeCheck, roles: DESK, count: (m) => m.pendingApprovals },
  { href: "/app/attendance", label: "Door & check-ins", icon: DoorOpen, roles: ALL },
  { href: "/app/whatsapp", label: "WhatsApp", icon: MessageCircle, roles: DESK, count: (m) => m.toSend },
  { href: "/app/import", label: "Import members", icon: FileUp, roles: ["owner", "manager"] },
  { href: "/app/billing", label: "Billing", icon: CreditCard, roles: ["owner", "support"] },
  { href: "/app/settings", label: "Settings", icon: Settings, roles: ["owner", "manager", "support"] },
  { href: "/app/account", label: "My account", icon: UserRound, roles: ALL },
];

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const me = useMe();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.filter((n) => me.role && n.roles.includes(me.role)).map(({ href, label, icon: Icon, count }) => {
        const active = href === "/app" ? path === "/app" : path.startsWith(href);
        const n = count?.(me) ?? 0;
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={cx("flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-colors", active ? "bg-white/10 font-medium text-white" : "text-white/65 hover:bg-white/5 hover:text-white")}>
            <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
            <span className="flex-1">{label}</span>
            {n > 0 && <span className="rounded-full bg-marigold px-2 py-px text-[11px] font-semibold text-iron">{n > 99 ? "99+" : n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

export async function signOut() {
  await api.post("/api/auth/logout").catch(() => {});
  location.href = "/login";
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const me = useMe();
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-iron px-4 py-5 text-white">
      <Link href="/app" className="px-2" onClick={onNavigate}><Logo light /></Link>
      <div className="rounded-[12px] border border-white/10 px-3 py-3">
        {me.gyms.length > 1 && me.role !== "support" ? (
          <select aria-label="Gym" className="w-full bg-iron text-[14px] font-semibold text-white" value={me.gym!.id}
            onChange={async (e) => { if (await act(() => api.post("/api/account/gym", { gymId: e.target.value }))) location.href = "/app"; }}>
            {me.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        ) : <p className="text-[14px] font-semibold leading-tight">{me.gym!.name}</p>}
        <p className="mt-0.5 text-xs text-white/55">{[me.gym!.area, me.gym!.city].filter(Boolean).join(", ") || "Add your area in Settings"}</p>
      </div>
      <Nav onNavigate={onNavigate} />
      <div className="mt-auto space-y-2 border-t border-white/10 pt-4">
        <p className="px-3 text-[13px] text-white/80">{me.user.name}<span className="block text-xs text-white/50">{ROLE_LABEL[me.role!]}</span></p>
        {me.user.isPlatformAdmin && <Link href="/admin" className="block px-3 text-[13px] text-white/60 hover:text-white">GymDost admin</Link>}
        <button onClick={signOut} className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-white/60 hover:bg-white/5 hover:text-white"><LogOut size={15} /> Sign out</button>
      </div>
    </div>
  );
}

function Notice() {
  const me = useMe();
  const sub = me.subscription;
  const left = sub ? diffDays(todayIn(me.gym!.timezone, new Date(sub.trialEndsAt)), me.today) : 0;
  const text =
    me.role === "support" ? "You're looking at this gym as GymDost support. You can see but not change anything, and the owner can see this visit."
    : me.locked ? me.locked
    : sub?.status === "past_due" ? (me.role === "owner" ? "Your GymDost invoice is overdue. Pay it under Billing to keep everything running." : "This gym's GymDost invoice is overdue. The owner can pay it under Billing.")
    : sub?.status === "trialing" && left <= 7 && me.role === "owner" ? (left > 0 ? `Your free trial ends in ${left} ${left === 1 ? "day" : "days"}.` : "Your free trial ends today.")
    : null;
  if (!text) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 border-b border-line bg-marigold-soft px-5 py-2 text-[13px] text-due lg:px-8" role="status">
      <span>{text}</span>
      {me.role === "owner" && <Link href="/app/billing" className="font-medium underline">Open Billing</Link>}
      {me.role === "support" && <Link href="/admin" className="font-medium underline">Back to admin</Link>}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  return (
    <div className="min-h-screen bg-chalk">
      <aside className="fixed inset-y-0 left-0 hidden w-[248px] lg:block"><Sidebar /></aside>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-iron px-4 lg:hidden">
        <Link href="/app"><Logo light /></Link>
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-white" aria-label="Open menu"><Menu size={22} /></button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 bg-iron/50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="relative h-full w-[280px]" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setOpen(false)} className="absolute right-3 top-4 z-10 p-1 text-white/70" aria-label="Close menu"><X size={20} /></button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </div>
        </div>
      )}
      <div className="lg:pl-[248px]">
        <Notice />
        <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
      <Toaster />
    </div>
  );
}
