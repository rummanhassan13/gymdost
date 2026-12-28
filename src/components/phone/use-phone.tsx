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
// A sheet of paper is narrower than the line above. Printing from a computer must not turn the page into the phone app.
let printing = false, last = false;
if (typeof window !== "undefined") { addEventListener("beforeprint", () => { printing = true; }); addEventListener("afterprint", () => { printing = false; }); }
const isPhone = () => (printing ? last : (last = window.matchMedia?.(QUERY)?.matches ?? false));
/** True where the phone app's screens belong. */
export function usePhone() {
  const guess = useContext(Guess);
  return useSyncExternalStore(subscribe, isPhone, () => guess);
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
    let w: Watcher | null = null;
    // One watcher hears one Back. If the owner stays open (a form asks first), the next Back needs a new one.
    const watch = () => { try { w = new Make(); w.onclose = () => { latest.current(); watch(); }; } catch { w = null; /* not allowed right now */ } };
    watch();
    return () => w?.destroy();
  }, [on]);
}

const TYPING = "input:not([type=checkbox],[type=radio],[type=file],[type=button]),textarea";
/** How much of the bottom of the screen the keyboard covers, in pixels. Only while something is being typed in, because zooming and turning the phone change the same figures. */
export function useKeyboard() {
  return useSyncExternalStore((tell) => {
    const v = window.visualViewport;
    v?.addEventListener("resize", tell); v?.addEventListener("scroll", tell); addEventListener("focusin", tell); addEventListener("focusout", tell);
    return () => { v?.removeEventListener("resize", tell); v?.removeEventListener("scroll", tell); removeEventListener("focusin", tell); removeEventListener("focusout", tell); };
  }, () => {
    const v = window.visualViewport;
    const n = v && v.scale === 1 && document.activeElement?.matches(TYPING) ? Math.round(window.innerHeight - v.height - v.offsetTop) : 0;
    return n > 60 ? n : 0;
  }, () => 0);
}
