"use client";
import { ChevronLeft, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useCloseOnBack, useKeyboard } from "./use-phone";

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

/** A panel that comes up from the bottom. Drag it down, tap beside it, or press Back to close. */
export function Sheet({ onClose, title, children, foot }: { onClose: () => void; title: string; children: ReactNode; /** Stays in view under the scrolling part */ foot?: ReactNode }) {
  const { leaving, leave } = useLeave(onClose);
  const keyboard = useKeyboard();
  const panel = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const from = useRef<{ y: number; at: number } | null>(null);
  useCloseOnBack(leave);
  useEffect(() => { panel.current?.focus({ preventScroll: true }); }, []);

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
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1" style={{ paddingBottom: foot ? 16 : "calc(20px + env(safe-area-inset-bottom))" }}>{children}</div>
        {foot && <div className="shrink-0 border-t border-line px-5 pt-3" style={{ paddingBottom: "calc(12px + env(safe-area-inset-bottom))" }}>{foot}</div>}
      </div>
    </div>
  );
}

/** Buttons at the bottom of a pushed screen: always in view, above the keyboard. */
function Foot({ children }: { children: ReactNode }) {
  const keyboard = useKeyboard();
  return <div className="sticky z-10 shrink-0 border-t border-line bg-paper" style={{ bottom: keyboard }}><div className="mx-auto max-w-[720px] px-4 pt-3" style={{ paddingBottom: keyboard ? 12 : "calc(12px + env(safe-area-inset-bottom))" }}>{children}</div></div>;
}

/** A whole screen that slides in over the one you were on, with a way back. */
export function PushedScreen({ onClose, title, action, foot, children }: { onClose: () => void; title: ReactNode; action?: ReactNode; /** Stays in view at the bottom */ foot?: ReactNode; children: ReactNode }) {
  const { leaving, leave } = useLeave(onClose);
  const id = useId(), ref = useRef<HTMLDivElement>(null);
  useCloseOnBack(leave);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  return (
    <div data-sheet="" ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
      className={`fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-chalk outline-none focus-visible:shadow-none ${foot ? "flex flex-col" : ""} ${leaving ? "push-leave" : "push-come"}`}>
      <div className="sticky top-0 z-10 shrink-0 bg-iron text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex min-h-14 max-w-[720px] items-center gap-1 px-2">
          <button type="button" onClick={leave} aria-label="Close" className="flex size-11 shrink-0 items-center justify-center rounded-full active:bg-white/10"><ChevronLeft size={26} /></button>
          <div id={id} className="min-w-0 flex-1 text-[17px] font-semibold [&_.text-ink-3]:text-white/65">{title}</div>
          {action}
        </div>
      </div>
      <div className={foot ? "mx-auto w-full max-w-[720px] flex-1 shrink-0 basis-auto pb-6" : "mx-auto max-w-[720px]"} style={foot ? undefined : { paddingBottom: "calc(24px + env(safe-area-inset-bottom))" }}>{children}</div>
      {foot && <Foot>{foot}</Foot>}
    </div>
  );
}
