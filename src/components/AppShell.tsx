"use client";

import {
  CalendarClock,
  DoorOpen,
  FileUp,
  Inbox,
  LayoutDashboard,
  Menu,
  MessageCircle,
  ReceiptText,
  RotateCcw,
  Settings,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useStore } from "@/lib/store";
import { Logo } from "./Logo";
import { Toaster, cx } from "./ui";

const NAV = [
  { href: "/app", label: "Today", icon: LayoutDashboard },
  { href: "/app/inbox", label: "Payment inbox", icon: Inbox, badge: "inbox" as const },
  { href: "/app/renewals", label: "Renewals", icon: CalendarClock },
  { href: "/app/members", label: "Members", icon: Users },
  { href: "/app/payments", label: "Payments", icon: ReceiptText },
  { href: "/app/attendance", label: "Door & check-ins", icon: DoorOpen },
  { href: "/app/whatsapp", label: "WhatsApp", icon: MessageCircle },
  { href: "/app/import", label: "Import members", icon: FileUp },
  { href: "/app/settings", label: "Settings", icon: Settings },
];

function useHydrated() {
  return useSyncExternalStore(
    (cb) => useStore.persist.onFinishHydration(cb),
    () => useStore.persist.hasHydrated(),
    () => false,
  );
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const pending = useStore((s) => s.inbox.filter((i) => i.status === "pending").length);
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {NAV.map(({ href, label, icon: Icon, badge }) => {
        const active = href === "/app" ? path === "/app" : path.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-colors",
              active ? "bg-white/10 font-medium text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
            )}
          >
            <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
            <span className="flex-1">{label}</span>
            {badge === "inbox" && pending > 0 && (
              <span className="rounded-full bg-marigold px-2 py-px text-[11px] font-semibold text-iron">{pending}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

function RoleSwitch() {
  const role = useStore((s) => s.role);
  const setRole = useStore((s) => s.setRole);
  return (
    <div className="rounded-[12px] bg-white/5 p-1" role="group" aria-label="View as">
      {(["owner", "receptionist"] as const).map((r) => (
        <button
          key={r}
          onClick={() => setRole(r)}
          aria-pressed={role === r}
          className={cx(
            "h-8 w-1/2 rounded-[9px] text-[13px] font-medium capitalize transition-colors",
            role === r ? "bg-white text-iron" : "text-white/70 hover:text-white",
          )}
        >
          {r}
        </button>
      ))}
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const gym = useStore((s) => s.settings.gymName);
  const area = useStore((s) => s.settings.area);
  const role = useStore((s) => s.role);
  const actor = useStore((s) => s.actorName());
  const reset = useStore((s) => s.resetDemo);
  return (
    <div className="flex h-full flex-col gap-6 bg-iron px-4 py-5 text-white">
      <Link href="/" className="px-2" onClick={onNavigate}>
        <Logo light />
      </Link>
      <div className="rounded-[12px] border border-white/10 px-3 py-3">
        <p className="text-[14px] font-semibold leading-tight">{gym}</p>
        <p className="mt-0.5 text-xs text-white/55">{area}</p>
      </div>
      <Nav onNavigate={onNavigate} />
      <div className="mt-auto space-y-3">
        <div>
          <p className="mb-1.5 px-1 text-xs text-white/50">Viewing as</p>
          <RoleSwitch />
          <p className="mt-1.5 px-1 text-xs text-white/50">
            Signed in as {actor}
            {role === "receptionist" && " — revenue hidden, can't reverse payments"}
          </p>
        </div>
        <button onClick={reset} className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-white/60 hover:bg-white/5 hover:text-white">
          <RotateCcw size={15} /> Reset demo data
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!useStore.persist.hasHydrated()) void useStore.persist.rehydrate();
  }, []);

  return (
    <div className="min-h-screen bg-chalk">
      <aside className="fixed inset-y-0 left-0 hidden w-[248px] lg:block">
        <Sidebar />
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between bg-iron px-4 lg:hidden">
        <Link href="/app">
          <Logo light />
        </Link>
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 text-white" aria-label="Open menu">
          <Menu size={22} />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 bg-iron/50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="h-full w-[280px]" onClick={(e) => e.stopPropagation()}>
            <div className="relative h-full">
              <button onClick={() => setOpen(false)} className="absolute right-3 top-4 z-10 p-1 text-white/70" aria-label="Close menu">
                <X size={20} />
              </button>
              <Sidebar onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        <div className="border-b border-line bg-marigold-soft px-5 py-2 text-[13px] text-due lg:px-8">
          Demo with sample data for a made-up gym. Nothing is sent to real phones; WhatsApp, payments and the fingerprint device are simulated.
        </div>
        <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-8 md:py-8">
          {hydrated ? children : <div className="h-[60vh] animate-pulse rounded-2xl bg-paper" aria-label="Loading" />}
        </main>
      </div>
      <Toaster />
    </div>
  );
}
