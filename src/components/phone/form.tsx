"use client";
import { Check, ChevronsUpDown, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { PushedScreen, Sheet } from "./sheet";

/* Pieces for screens where things are set, chosen or filled in. */

/** Escape closes the one on top, not everything that is open. */
function useEscape(onClose: () => void) {
  useEffect(() => {
    const mine = document.querySelectorAll("[data-sheet]").length;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape" && document.querySelectorAll("[data-sheet]").length <= mine) onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

/** One part of a screen, slid in over it. `foot` stays in view at the bottom. */
export function Part({ title, onClose, foot, action, children }: { title: ReactNode; onClose: () => void; foot?: ReactNode; action?: ReactNode; children: ReactNode }) {
  useEscape(onClose);
  return <PushedScreen onClose={onClose} title={title} action={action} foot={foot}><div className="px-4 pt-5">{children}</div></PushedScreen>;
}

/** A sheet whose buttons stay in view under what scrolls. */
export function FootSheet({ title, onClose, foot, children }: { title: string; onClose: () => void; foot?: ReactNode; children: ReactNode }) {
  useEscape(onClose);
  return <Sheet onClose={onClose} title={title} foot={foot}>{children}</Sheet>;
}

/** On or off, as a line in a `Group`. On is the yellow dot. */
export function ToggleRow({ title, sub, checked, onChange, disabled }: { title: ReactNode; sub?: ReactNode; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cx("relative flex min-h-[60px] items-center gap-4 px-4 py-2.5", disabled ? "text-ink-3" : "active:bg-chalk")}>
      <span className="min-w-0 flex-1"><span className="block text-[16px] font-medium leading-snug">{title}</span>{sub && <span className="mt-0.5 block text-[14px] leading-snug text-ink-3">{sub}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative h-[30px] w-[50px] shrink-0 rounded-full bg-edge transition-colors duration-200 after:absolute after:left-[3px] after:top-[3px] after:size-6 after:rounded-full after:bg-white after:transition-transform after:duration-200 peer-checked:bg-iron peer-checked:after:translate-x-5 peer-checked:after:bg-marigold peer-focus-visible:ring-2 peer-focus-visible:ring-marigold peer-focus-visible:ring-offset-2 peer-disabled:opacity-45" />
    </label>
  );
}

/** One choice out of a list, as a line in a `Group`. The phone's own list opens. `children` are the options. */
export function PickRow({ label, title, sub, value, shown, onChange, disabled, children }: { label: string; /** When it isn't the label */ title?: ReactNode; sub?: ReactNode; value: string | number; /** What is chosen, in words */ shown: ReactNode; onChange: (v: string) => void; disabled?: boolean; children: ReactNode }) {
  return (
    <div className={cx("relative flex min-h-[60px] items-center gap-3 px-4 py-2.5 has-[select:focus-visible]:bg-marigold-soft", disabled ? "text-ink-3" : "active:bg-chalk")}>
      <span aria-hidden className="min-w-0 flex-1"><span className="block text-[16px] font-medium leading-snug">{title ?? label}</span>{sub && <span className="mt-0.5 block text-[14px] leading-snug text-ink-3">{sub}</span>}</span>
      <span aria-hidden className={cx("max-w-[52%] text-right text-[15px] leading-snug [overflow-wrap:anywhere]", disabled ? "text-ink-3" : "text-ink-2")}>{shown}</span>
      {!disabled && <ChevronsUpDown size={16} aria-hidden className="-mr-1 shrink-0 text-ink-3" />}
      <select aria-label={label} className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0 disabled:cursor-default" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>{children}</select>
    </div>
  );
}

/** A line of text people should read before they go on. */
export function Note({ children, tone = "warn", action }: { children: ReactNode; tone?: "warn" | "bad"; /** A link or button, on a line of its own */ action?: ReactNode }) {
  return (
    <div role={tone === "bad" ? "alert" : undefined} className={cx("mb-4 flex gap-2.5 rounded-[18px] px-4 py-3 text-[15px] leading-snug", tone === "warn" ? "bg-marigold-soft text-due" : "bg-overdue-soft text-overdue")}>
      <TriangleAlert size={18} aria-hidden className="mt-px shrink-0" /><div className="min-w-0">{children}{action && <div className="-mb-2 font-semibold underline underline-offset-2 [&>*]:flex [&>*]:min-h-11 [&>*]:items-center">{action}</div>}</div>
    </div>
  );
}

/** Something to take to another app: tap to copy. */
export function CopyRow({ label, value, copy }: { label: string; value: string; /** What to copy, when it isn't what is shown */ copy?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  return (
    <button type="button" aria-label={`Copy ${label}`} className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-line/60"
      onClick={async () => { try { await navigator.clipboard.writeText(copy ?? value); setCopied(true); } catch { /* it can be read and typed */ } }}>
      <span className="min-w-0 flex-1"><span className="block text-[14px] text-ink-3">{label}</span><span className="block text-[17px] font-semibold leading-snug [overflow-wrap:anywhere]">{value}</span></span>
      <span aria-live="polite" className={cx("flex shrink-0 items-center gap-1.5 text-[14px] font-medium", copied ? "text-paid" : "text-ink-2")}>{copied ? <><Check size={16} aria-hidden /> Copied</> : <><Copy size={16} aria-hidden /> Copy</>}</span>
    </button>
  );
}
