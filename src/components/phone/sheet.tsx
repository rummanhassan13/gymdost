"use client";
import { ChevronLeft, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useCloseOnBack, useKeyboard, usePhone } from "./use-phone";

const LEAVE = 190;
/** Closes with a movement: plays it, then tells the owner. */
function useLeave(onClose: () => void) {
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const leave = useCallback(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    setLeaving(true);
    clearTimeout(timer.current);
    // If the owner decides to stay open (a form that isn't finished), the sheet comes back.
    timer.current = setTimeout(() => { onClose(); setLeaving(false); }, LEAVE);
  }, [onClose]);
  return { leaving, leave };
}

const Leave = createContext<(() => void) | null>(null);
/** Closes the sheet this is in with its own movement. Null outside one. */
export const useLeaveSheet = () => useContext(Leave);

/** Moves the focus into what just opened, unless a field in it already asked for it (autoFocus). */
const focusOn = (el: HTMLElement | null) => { if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); };

const FootSlot = createContext<HTMLElement | null | undefined>(undefined);
/**
 * The buttons at the end of a form that opens in a `Modal`: in a sheet they stay in view at its bottom, anywhere else they
 * stand where you write them. In a sheet they are outside the form, so give the submit button the form's id (`form={id}`).
 */
export function SheetFoot({ children, className }: { children: ReactNode; className?: string }) {
  const at = useContext(FootSlot);
  if (at === null) return null; // the sheet is there in a moment
  return at ? createPortal(<div className={className}>{children}</div>, at) : <div className={className}>{children}</div>;
}

/** A panel that comes up from the bottom. Drag it down, tap beside it, or press Back to close. */
export function Sheet({ onClose, title, children, foot }: { onClose: () => void; title: string; children: ReactNode; /** Stays in view under the scrolling part */ foot?: ReactNode }) {
  const { leaving, leave } = useLeave(onClose);
  const keyboard = useKeyboard();
  const panel = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const from = useRef<{ y: number; at: number } | null>(null);
  useCloseOnBack(leave);
  useEffect(() => { focusOn(panel.current); }, []);

  const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest("button")) return; from.current = { y: e.clientY, at: e.timeStamp }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => { if (from.current) setDrag(Math.max(0, e.clientY - from.current.y)); };
  const up = (e: PointerEvent) => {
    if (!from.current) return;
    const far = Math.max(0, e.clientY - from.current.y), fast = far / Math.max(1, e.timeStamp - from.current.at);
    from.current = null;
    if (far > 120 || (far > 30 && fast > 0.6)) leave(); else setDrag(null);
  };
  return (
    <div data-sheet="" className={`fixed inset-0 z-50 flex items-end justify-center ${leaving ? "fade-leave" : "fade-come"} bg-iron/60`} style={{ paddingBottom: keyboard }} onClick={(e) => { if (e.target === e.currentTarget) leave(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={`flex max-h-full w-full max-w-[640px] flex-col overflow-hidden rounded-t-[24px] bg-paper outline-none focus-visible:shadow-none ${leaving ? "sheet-leave" : "sheet-come"}`}
        style={{ maxHeight: `calc(${keyboard ? "100%" : "92dvh"} - env(safe-area-inset-top))`, ...(drag !== null && !leaving ? { transform: `translateY(${drag}px)`, transition: "none" } : drag !== null ? { ["--from" as string]: `${drag}px` } : {}) }}>
        <div className="shrink-0 touch-none select-none px-5 pb-3 pt-2.5" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span aria-hidden className="mx-auto mb-2.5 block h-[5px] w-10 rounded-full bg-line-strong" />
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[21px] font-extrabold leading-tight tracking-[-0.022em]">{title}</h2>
            <button type="button" onClick={leave} aria-label="Close" className="-mr-1.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-chalk text-ink-2 active:bg-line"><X size={19} /></button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1 [--end:calc(20px+env(safe-area-inset-bottom))] [&:has(+:not(:empty))]:[--end:16px] [&:has([data-foot])]:scroll-pb-32" style={{ ["--side" as string]: "20px", paddingBottom: "var(--end)" }}><Leave value={leave}><FootSlot value={slot}>{children}</FootSlot></Leave></div>
        <div ref={setSlot} className={`shrink-0 border-t border-line px-5 pt-3 empty:hidden ${keyboard ? "pb-2.5" : "pb-[calc(12px+env(safe-area-inset-bottom))]"}`}>{foot}</div>
      </div>
    </div>
  );
}

/** A whole screen that slides in over the one you were on, with a way back. */
export function PushedScreen({ onClose, title, action, hero, foot, children }: { onClose: () => void; title: ReactNode; action?: ReactNode; /** Goes on the dark part and scrolls away; the title then moves into the bar */ hero?: ReactNode; /** Stays in view at the bottom, above the keyboard */ foot?: ReactNode; children: ReactNode }) {
  const { leaving, leave } = useLeave(onClose);
  const id = useId(), ref = useRef<HTMLDivElement>(null), name = useRef<HTMLSpanElement>(null);
  const [past, setPast] = useState(false), withHero = !!hero;
  const keyboard = useKeyboard();
  useCloseOnBack(leave);
  useEffect(() => { focusOn(ref.current); }, []);
  useEffect(() => {
    if (!name.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setPast(!e.isIntersecting), { root: ref.current, rootMargin: "-56px 0px 0px 0px" });
    o.observe(name.current);
    return () => o.disconnect();
  }, [withHero]);
  return (
    <div data-sheet="" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      style={{ bottom: keyboard }}
      className={`fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-chalk outline-none focus-visible:shadow-none [&:has([data-foot])]:scroll-pb-32 ${foot ? "flex flex-col" : ""} ${leaving ? "push-leave" : "push-come"}`}>
      <div className="sticky top-0 z-10 shrink-0 bg-iron text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex min-h-14 max-w-[720px] items-center gap-1 px-2">
          <button type="button" onClick={leave} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-white/10"><ChevronLeft size={26} /></button>
          <div id={id} className={`min-w-0 flex-1 text-[17px] font-semibold transition-all duration-200 [&_.text-ink-3]:text-white/65 ${hero && !past ? "translate-y-1.5 opacity-0" : ""}`}>{title}</div>
          {action}
        </div>
      </div>
      {hero && (
        <>
          <div className="relative shrink-0 bg-iron text-white">
            <span ref={name} aria-hidden className="absolute left-0 top-12 size-px" />
            <div className="mx-auto max-w-[720px] px-4 pb-10 pt-1">{hero}</div>
          </div>
          <div aria-hidden className="relative -mt-5 h-5 shrink-0 rounded-t-[20px] bg-chalk" />
        </>
      )}
      <div className={foot ? "mx-auto w-full max-w-[720px] flex-1 shrink-0 basis-auto pb-6" : "mx-auto max-w-[720px]"} style={foot ? undefined : { ["--end" as string]: "calc(24px + env(safe-area-inset-bottom))", paddingBottom: "var(--end)" }}>{children}</div>
      {foot && <div className="sticky bottom-0 z-10 shrink-0 border-t border-line bg-paper"><div className="mx-auto max-w-[720px] px-4 pt-3" style={{ paddingBottom: keyboard ? 12 : "calc(12px + env(safe-area-inset-bottom))" }}>{foot}</div></div>}
    </div>
  );
}

/**
 * The buttons of a form or a long screen, as the last thing inside a `Sheet` or `PushedScreen`: they stay in view while the
 * rest scrolls, and above the keyboard. For content that knows its own buttons; otherwise use the sheet's `foot`.
 */
export function Foot({ note, children }: { /** One line over the buttons */ note?: ReactNode; children: ReactNode }) {
  return (
    <div data-foot="" className="sticky bottom-0 z-[5] border-t border-line bg-paper pt-3"
      style={{ marginInline: "calc(-1 * var(--side, 0px))", marginBottom: "calc(-1 * var(--end, 0px))", paddingInline: "var(--side, 16px)", paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>
      {note && <div className="mb-2.5 text-[15px] leading-snug">{note}</div>}
      <div className="flex gap-2.5 [&>*]:flex-auto">{children}</div>
    </div>
  );
}

/** The buttons under a form: at the right on a computer, always in view at the bottom of the sheet on a phone. */
export function Actions({ children }: { children: ReactNode }) {
  return usePhone() ? <Foot>{children}</Foot> : <div className="flex flex-wrap justify-end gap-2">{children}</div>;
}
