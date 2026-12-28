"use client";
import { createContext, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

/** Below this width the dashboard is the phone app: its own bars, sheets and screens. The `app:` classes in globals.css use the same line. */
const QUERY = "(max-width: 1023.98px)";
const Guess = createContext(false);

/** `guess` is what the server read from the browser's headers, so a phone's first picture is already the phone's. */
export const PhoneProvider = ({ guess, children }: { guess: boolean; children: ReactNode }) => <Guess.Provider value={guess}>{children}</Guess.Provider>;

const subscribe = (tell: () => void) => {
  const m = window.matchMedia?.(QUERY);
  m?.addEventListener("change", tell);
  return () => m?.removeEventListener("change", tell);
};
/** True where the phone app's screens belong. */
export function usePhone() {
  const guess = useContext(Guess);
  return useSyncExternalStore(subscribe, () => window.matchMedia?.(QUERY)?.matches ?? false, () => guess);
}

type Watcher = { onclose: (() => void) | null; destroy(): void };
/**
 * Android's Back button (or gesture) closes what is open instead of leaving the screen. Where the browser can't tell us,
 * as on an iPhone, which has no such button, nothing happens. Escape is handled by the caller.
 */
export function useCloseOnBack(onClose: () => void, on = true) {
  const latest = useRef(onClose);
  useEffect(() => { latest.current = onClose; });
  useEffect(() => {
    const Make = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher;
    if (!on || !Make) return;
    let w: Watcher | null = null, again: ReturnType<typeof setTimeout> | undefined;
    // Each one works once. If the owner decided to stay open, the next Back has to be caught as well.
    const watch = () => { try { w = new Make(); w.onclose = () => { latest.current(); again = setTimeout(watch, 400); }; } catch { /* not allowed right now */ } };
    watch();
    return () => { clearTimeout(again); w?.destroy(); };
  }, [on]);
}

/** How much of the bottom of the screen the keyboard covers, in pixels. */
export function useKeyboard() {
  return useSyncExternalStore((tell) => {
    const v = window.visualViewport;
    v?.addEventListener("resize", tell); v?.addEventListener("scroll", tell);
    return () => { v?.removeEventListener("resize", tell); v?.removeEventListener("scroll", tell); };
  }, () => { const v = window.visualViewport; const n = v && v.scale === 1 ? Math.round(window.innerHeight - v.height - v.offsetTop) : 0; return n > 60 ? n : 0; }, () => 0);
}
