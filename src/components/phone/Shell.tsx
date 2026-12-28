"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { refresh } from "@/lib/api";
import { isActive } from "../nav";
import { useCanDo, useMe } from "../session";
import { BOWL, BOWL_WIDTH, DOT } from "../logo-shapes";
import { KeepSignedIn } from "./KeepSignedIn";
import { QuickSheet } from "./QuickSheet";
import { tabsFor, type Tab } from "./tabs";
import { walked } from "./trail";

function TabLink({ tab, active }: { tab: Tab; active: boolean }) {
  const me = useMe(), n = tab.count?.(me) ?? 0, Icon = tab.icon;
  return (
    <Link href={tab.href} aria-current={active ? "page" : undefined} onClick={(e) => { if (active) { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); } }}
      className={cx("relative flex h-full flex-1 flex-col items-center justify-center gap-1 text-[12px] font-medium transition-colors", active ? "text-ink" : "text-ink-3")}>
      <span aria-hidden className={cx("absolute top-0 h-[3px] w-7 rounded-b-full bg-marigold transition-transform duration-300", active ? "scale-x-100" : "scale-x-0")} />
      <span className="relative mt-0.5">
        <Icon size={23} strokeWidth={active ? 2.3 : 1.8} aria-hidden />
        {n > 0 && <span className="num absolute -right-2.5 -top-1.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-marigold px-1 text-[11px] font-bold leading-none text-iron ring-2 ring-paper">{n > 99 ? "99+" : n}</span>}
      </span>
      {tab.label}
    </Link>
  );
}

function TabBar({ onAdd }: { onAdd: () => void }) {
  const me = useMe(), path = usePathname() ?? "/app", canAdd = useCanDo("payments") && me.role !== "trainer";
  const tabs = tabsFor(me), known = tabs.some((t) => t.href !== "/app" && isActive(t.href, path)) || path === "/app";
  // A screen that has no place in the bar belongs to More
  const link = (t: Tab) => <TabLink key={t.href} tab={t} active={known ? isActive(t.href, path) : t.href === "/app/more"} />;
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto flex h-[62px] max-w-[640px] items-stretch px-1">
        {tabs.slice(0, canAdd ? 2 : undefined).map(link)}
        {canAdd && (
          <div className="flex flex-1 items-start justify-center">
            <button type="button" onClick={onAdd} aria-label="Add something" className="-mt-4 flex size-[58px] items-center justify-center rounded-full bg-marigold text-iron shadow-[0_6px_16px_-4px_rgba(24,37,43,.35)] ring-4 ring-paper transition-transform active:scale-90"><Plus size={28} strokeWidth={2.6} aria-hidden /></button>
          </div>
        )}
        {canAdd && tabs.slice(2).map(link)}
      </div>
    </nav>
  );
}

/** Pull the screen down to get the newest figures. The logo's dot drops into its bowl while they come. */
function PullToRefresh() {
  const [pull, setPull] = useState(0), [busy, setBusy] = useState(false);
  const from = useRef<{ x: number; y: number } | null>(null), at = useRef(0), working = useRef(false);
  useEffect(() => {
    const ENOUGH = 74;
    const start = (e: TouchEvent) => { from.current = !working.current && e.touches.length === 1 && scrollY <= 0 && !document.querySelector("[data-sheet]") ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; };
    const move = (e: TouchEvent) => {
      if (!from.current) return;
      const dy = e.touches[0].clientY - from.current.y, dx = Math.abs(e.touches[0].clientX - from.current.x);
      if (scrollY > 0 || (at.current === 0 && (dy < 0 || dx > Math.abs(dy)))) { from.current = null; at.current = 0; return setPull(0); }
      at.current = Math.max(0, Math.min(110, dy * 0.45));
      setPull(at.current);
    };
    const end = async () => {
      if (!from.current) return;
      from.current = null;
      const far = at.current; at.current = 0;
      if (far < ENOUGH) return setPull(0);
      working.current = true; setBusy(true); setPull(62);
      await Promise.all([Promise.resolve(refresh()).catch(() => {}), new Promise((r) => setTimeout(r, 650))]);
      working.current = false; setBusy(false); setPull(0);
    };
    addEventListener("touchstart", start, { passive: true }); addEventListener("touchmove", move, { passive: true });
    addEventListener("touchend", end); addEventListener("touchcancel", end);
    return () => { removeEventListener("touchstart", start); removeEventListener("touchmove", move); removeEventListener("touchend", end); removeEventListener("touchcancel", end); };
  }, []);
  const p = Math.min(1, pull / 74);
  return (
    <div aria-hidden={!busy} role={busy ? "status" : undefined} className={cx("pointer-events-none fixed inset-x-0 z-30 flex justify-center", !pull && "invisible")} style={{ top: "calc(env(safe-area-inset-top) - 8px)", transform: `translateY(${pull}px)`, opacity: p, transition: from.current ? "none" : "transform 260ms cubic-bezier(.2,.7,.2,1), opacity 260ms" }}>
      <span className="flex size-12 items-center justify-center rounded-full bg-paper shadow-[0_4px_14px_rgba(24,37,43,.25)]">
        <svg width={28} height={26} viewBox="215 160 824 790">
          <path d={BOWL} fill="none" stroke="#18252b" strokeWidth={BOWL_WIDTH} strokeLinecap="round" />
          <circle cx={DOT.x} cy={DOT.y} r={DOT.r} fill="#f2a900" className={busy ? "dot-bounce" : undefined} style={busy ? undefined : { transform: `translateY(${-170 * (1 - p)}px)` }} />
        </svg>
      </span>
      {busy && <span className="sr-only">Getting the newest figures</span>}
    </div>
  );
}

/** The phone app around every screen: bar at the bottom, the yellow button, pull to refresh. */
export function PhoneShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/app";
  const [adding, setAdding] = useState(false);
  useEffect(() => { walked(path); setAdding(false); }, [path]);
  return (
    <>
      <KeepSignedIn />
      <PullToRefresh />
      <main key={path} className="screen-in mx-auto min-h-[100dvh] max-w-[720px] px-4" style={{ paddingBottom: "calc(110px + env(safe-area-inset-bottom))" }}>{children}</main>
      <TabBar onAdd={() => setAdding(true)} />
      {adding && <Suspense><QuickSheet onClose={() => setAdding(false)} /></Suspense>}
    </>
  );
}
