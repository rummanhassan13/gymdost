"use client";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { Notice } from "../Notice";
import { Logo, LogoMark } from "../Logo";
import { useMe } from "../session";
import { tabsFor } from "./tabs";
import { cameFrom } from "./trail";

/* The pieces every screen of the phone app is made of. Look first, then add. */

/** Round button for the dark bar at the top. */
export function BarButton({ label, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return <button type="button" aria-label={label} {...rest} className={cx("relative flex size-11 shrink-0 items-center justify-center rounded-full text-white active:bg-white/15 disabled:opacity-40", className)} />;
}

function Back() {
  const go = cameFrom();
  return (
    <Link href="/app/more" aria-label="Back" onClick={(e) => { if (go) { e.preventDefault(); history.back(); } }} className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full active:bg-white/15">
      <ChevronLeft size={26} />
    </Link>
  );
}

/**
 * The top of a screen: a dark bar that stays, a big title that scrolls away (its name then moves into the bar), and the
 * light sheet the rest of the screen lies on. `children` go under the title, still on the dark part.
 * With `home`, on Today, the whole logo stays in the bar and the title is small: the figures under it are what counts.
 */
export function AppHeader({ title, sub, action, dot = true, home = false, children }: { title: string; sub?: ReactNode; action?: ReactNode; /** The yellow full stop */ dot?: boolean; home?: boolean; children?: ReactNode }) {
  const path = usePathname() ?? "/app", me = useMe();
  const big = useRef<HTMLHeadingElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!big.current || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setPast(!e.isIntersecting && e.boundingClientRect.top < 80), { rootMargin: "-64px 0px 0px 0px" });
    o.observe(big.current);
    return () => o.disconnect();
  }, []);
  const tab = tabsFor(me).some((t) => t.href === path);
  return (
    <>
      <div className="sticky top-0 z-20 mx-[calc(50%-50vw)] bg-iron text-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <div className="mx-auto flex h-14 max-w-[720px] items-center gap-2 px-4">
          {home ? <Logo width={124} onDark home /> : tab ? <Link href="/app" aria-label="Nafaro, Today" className="flex h-11 items-center"><LogoMark size={34} onDark /></Link> : <Back />}
          <p aria-hidden className={cx("min-w-0 flex-1 truncate text-[17px] font-semibold transition-all duration-200", past && !home ? "opacity-100" : "translate-y-1.5 opacity-0")}>{title}</p>
          {action && <div className="-mr-2 flex items-center">{action}</div>}
        </div>
      </div>
      <div className="mx-[calc(50%-50vw)] bg-iron text-white">
        <div className="mx-auto max-w-[720px] px-4 pb-10 pt-1">
          <h1 ref={big} className={cx("text-balance font-extrabold", home ? "text-[22px] leading-[1.15] tracking-[-0.02em]" : "text-[31px] leading-[1.06] tracking-[-0.03em]")}>{title}{dot && <span aria-hidden className="text-marigold">.</span>}</h1>
          {sub && <div className="mt-1.5 max-w-[46ch] text-[15px] leading-snug text-white/65">{sub}</div>}
          {children}
        </div>
      </div>
      <div aria-hidden className="mx-[calc(50%-50vw)] -mt-5 mb-1 h-5 rounded-t-[20px] bg-chalk" />
      <Notice card />
    </>
  );
}

/** A white group of rows. */
export function Group({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("mb-5", className)}>
      {(title || action) && (
        <div className="mb-2 flex min-h-8 items-center justify-between gap-3 px-1">
          {title && <h2 className="text-[17px] font-bold">{title}</h2>}
          {action}
        </div>
      )}
      <div className="overflow-hidden rounded-[18px] bg-paper [&>*+*]:border-t [&>*+*]:border-line">{children}</div>
    </section>
  );
}

/** One line to tap: something on the left, two lines of text, something on the right. A link with `href`, a button with `onClick`. */
export function Row({ lead, title, sub, trail, href, onClick, chevron = !!(href || onClick), disabled, label }: { lead?: ReactNode; title: ReactNode; sub?: ReactNode; trail?: ReactNode; href?: string; onClick?: () => void; chevron?: boolean; disabled?: boolean; label?: string }) {
  const inside = (
    <>
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium leading-snug">{title}</span>
        {sub && <span className="mt-0.5 block text-[14px] leading-snug text-ink-3">{sub}</span>}
      </span>
      {trail && <span className="shrink-0 text-right text-[14px]">{trail}</span>}
      {chevron && <ChevronRight size={18} aria-hidden className="-mr-1 shrink-0 text-line-strong" />}
    </>
  );
  const look = cx("flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left", (href || onClick) && "transition-colors active:bg-chalk", disabled && "opacity-45");
  return href ? <Link href={href} aria-label={label} className={look}>{inside}</Link>
    : onClick ? <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className={look}>{inside}</button>
    : <div className={look}>{inside}</div>;
}

/** A small square with an icon, for the start of a row. */
export const IconTile = ({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "dark" | "yellow" }) => (
  <span aria-hidden className={cx("flex size-10 shrink-0 items-center justify-center rounded-[12px]", tone === "soft" && "bg-chalk text-ink", tone === "dark" && "bg-iron text-white", tone === "yellow" && "bg-marigold text-iron")}>{children}</span>
);

/** Filters in one line that slides sideways. */
export function Chips<T extends string>({ value, onChange, items, label }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="no-bar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button key={it.value} type="button" role="tab" aria-selected={on} onClick={(e) => { onChange(it.value); e.currentTarget.scrollIntoView?.({ behavior: "smooth", block: "nearest", inline: "center" }); }}
            className={cx("flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-medium transition-colors", on ? "bg-iron text-white" : "bg-paper text-ink-2 active:bg-line")}>
            {it.label}{it.count !== undefined && " "}{it.count !== undefined && <span className={cx("num", on ? "text-marigold" : "text-ink-3")}>{it.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBar({ value, onChange, placeholder, label, onEnter }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; /** Instead of putting the keyboard away */ onEnter?: () => void }) {
  return (
    <div className="relative mb-3">
      <Search size={18} aria-hidden className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-3" />
      <input type="search" enterKeyHint="search" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { if (onEnter) { e.preventDefault(); onEnter(); } else e.currentTarget.blur(); } }}
        className="h-12 w-full appearance-none rounded-[14px] border border-edge bg-paper pl-11 pr-11 text-base placeholder:text-ink-3 focus:border-iron focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
      {value && <button type="button" aria-label="Clear the search" onClick={() => onChange("")} className="absolute right-1 top-1 flex size-10 items-center justify-center text-ink-3"><X size={18} /></button>}
    </div>
  );
}

/** One figure in a white tile. */
export function Figure({ label, value, note, bad, href }: { label: string; value: ReactNode; note?: ReactNode; bad?: boolean; href?: string }) {
  const inside = (
    <>
      <span className="block text-[14px] leading-snug text-ink-2">{label}</span>
      <span className={cx("mt-1 block font-display text-[30px] font-bold leading-none tracking-[-0.02em]", bad && "text-overdue")}>{value}</span>
      {note && <span className="mt-1.5 block text-[13px] leading-snug text-ink-3">{note}</span>}
    </>
  );
  const look = "block rounded-[18px] bg-paper p-4";
  return href ? <Link href={href} className={cx(look, "active:bg-line/60")}>{inside}</Link> : <div className={look}>{inside}</div>;
}

/** Grey shapes while the first answer is on its way. */
export function Waiting({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="overflow-hidden rounded-[18px] bg-paper">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-[68px] items-center gap-3 px-4">
          <span className="wait size-10 rounded-full" />
          <span className="flex-1 space-y-2"><span className="wait block h-3.5 rounded-full" style={{ width: `${52 - (i % 3) * 9}%` }} /><span className="wait block h-3 rounded-full" style={{ width: `${70 - (i % 4) * 8}%` }} /></span>
        </div>
      ))}
    </div>
  );
}

/** Nothing here, or it failed: says so in the middle, with one thing to do. */
export function Nothing({ title, body, action }: { title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rounded-[18px] bg-paper px-6 py-11 text-center">
      <span className="mx-auto mb-4 flex w-fit opacity-90"><LogoMark size={44} /></span>
      <p className="font-display text-[19px] font-bold leading-tight">{title}</p>
      {body && <p className="mx-auto mt-1.5 max-w-[36ch] text-[15px] leading-snug text-ink-3">{body}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}
