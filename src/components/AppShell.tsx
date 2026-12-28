"use client";

import { LogOut, Smartphone } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { act, api, ApiError } from "@/lib/api";
import { leave } from "@/lib/leave";
import { toast } from "@/lib/toast";
import { ROLE_LABEL } from "@/lib/types";
import { Logo } from "./Logo";
import { isActive, navFor } from "./nav";
import { Notice } from "./Notice";
import { PhoneShell } from "./phone/Shell";
import { usePhone } from "./phone/use-phone";
import { useMe } from "./session";
import { Toaster, cx } from "./ui";

function Nav() {
  const path = usePathname();
  const me = useMe();
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {navFor(me).map(({ href, label, icon: Icon, count }) => {
        const active = isActive(href, path);
        const n = count?.(me) ?? 0;
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined}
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

/** Only goes to the sign-in page once the server has really ended it. Without a connection you are still signed in, and it says so. */
export async function signOut() {
  try { await api.post("/api/auth/logout"); } catch (e) {
    return toast({ tone: "warn", title: "You're still signed in", body: e instanceof ApiError && e.code === "offline" ? "Signing out needs an internet connection. Connect and try again." : "Signing out didn't work. Try again in a minute." });
  }
  leave("/login");
}

function Sidebar() {
  const me = useMe();
  return (
    <div className="flex h-full flex-col gap-6 overflow-y-auto bg-iron px-4 py-5 text-white">
      <Link href="/app" className="px-2"><Logo onDark home /></Link>
      <div className="rounded-[12px] border border-white/10 px-3 py-3">
        {me.gyms.length > 1 && me.role !== "support" ? (
          <select aria-label="Gym" className="w-full bg-iron text-[14px] font-semibold text-white" value={me.gym!.id}
            onChange={async (e) => { if (await act(() => api.post("/api/account/gym", { gymId: e.target.value }))) location.href = "/app"; }}>
            {me.gyms.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        ) : <p className="text-[14px] font-semibold leading-tight">{me.gym!.name}</p>}
        <p className="mt-0.5 text-xs text-white/55">{[me.gym!.area, me.gym!.city].filter(Boolean).join(", ") || "Add your area in Settings"}</p>
      </div>
      <Nav />
      <div className="mt-auto space-y-2 border-t border-white/10 pt-4">
        <p className="px-3 text-[13px] text-white/80">{me.user.name}<span className="block text-xs text-white/50">{ROLE_LABEL[me.role!]}</span></p>
        {me.user.isPlatformAdmin && <Link href="/admin" className="block px-3 text-[13px] text-white/60 hover:text-white">Nafaro admin</Link>}
        {/* Not a Link: the page has to load in full to catch the browser's offer to install */}
        <a href="/get-app" className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-white/60 hover:bg-white/5 hover:text-white"><Smartphone size={15} /> Get the phone app</a>
        <button onClick={signOut} className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-white/60 hover:bg-white/5 hover:text-white"><LogOut size={15} /> Sign out</button>
      </div>
    </div>
  );
}

/** Around every screen of the dashboard: a menu at the side on a computer, the phone app on anything smaller. */
export function AppShell({ children }: { children: ReactNode }) {
  const phone = usePhone();
  return (
    <div className="nafaro-app min-h-screen bg-chalk">
      {phone ? <PhoneShell>{children}</PhoneShell> : (
        <>
          <aside className="fixed inset-y-0 left-0 hidden w-[248px] lg:block"><Sidebar /></aside>
          <div className="lg:pl-[248px]">
            <Notice />
            <main className="mx-auto max-w-[1240px] px-4 py-6 md:px-8 md:py-8">{children}</main>
          </div>
        </>
      )}
      <Toaster />
    </div>
  );
}
