"use client";

import { X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { initials } from "@/lib/format";
import { dismissToast, useToasts } from "@/lib/toast";
import { STATUS_LABEL, type MemberStatus } from "@/lib/types";
import { AppHeader } from "./phone/kit";
import { PushedScreen, Sheet } from "./phone/sheet";
import { usePhone } from "./phone/use-phone";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

type Variant = "primary" | "dark" | "outline" | "ghost" | "danger" | "wa";
export function Button({
  variant = "outline",
  size = "md",
  className,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  return (
    <button
      {...rest}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[10px] font-medium transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap app:rounded-[12px] app:transition-[background-color,transform] app:active:scale-[.97]",
        size === "sm" && "h-8 px-3 text-[13px] app:h-10 app:px-3.5 app:text-[14px]",
        size === "md" && "h-10 px-4 text-sm app:h-12 app:px-5 app:text-[16px]",
        size === "lg" && "h-12 px-5 text-[15px] app:h-14 app:text-[17px]",
        variant === "primary" && "bg-marigold text-iron hover:bg-[#dda000]",
        variant === "dark" && "bg-iron text-white hover:bg-iron-2",
        variant === "outline" && "border border-line-strong bg-paper text-ink hover:bg-chalk",
        variant === "ghost" && "text-ink-2 hover:bg-chalk hover:text-ink",
        variant === "danger" && "border border-overdue/30 bg-paper text-overdue hover:bg-overdue-soft",
        variant === "wa" && "bg-wa text-white hover:bg-[#186b42]",
        className,
      )}
    />
  );
}

const statusStyle: Record<MemberStatus, string> = {
  active: "bg-paid-soft text-paid",
  due_soon: "bg-due-soft text-due",
  due_today: "bg-marigold text-iron",
  overdue: "bg-overdue-soft text-overdue",
  frozen: "bg-frozen-soft text-frozen",
  lapsed: "bg-chalk text-ink-3 border border-line",
  archived: "bg-chalk text-ink-3 border border-line",
};
const statusDot: Record<MemberStatus, string> = {
  active: "bg-paid",
  due_soon: "bg-due",
  due_today: "bg-iron",
  overdue: "bg-overdue",
  frozen: "bg-frozen",
  lapsed: "bg-ink-3",
  archived: "bg-ink-3",
};

export function StatusBadge({ status }: { status: MemberStatus }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", statusStyle[status])}>
      <span className={cx("size-1.5 rounded-full", statusDot[status])} aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "ok" | "warn" | "bad" | "info" | "dark" }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
        tone === "neutral" && "bg-chalk text-ink-2 border border-line",
        tone === "ok" && "bg-paid-soft text-paid",
        tone === "warn" && "bg-due-soft text-due",
        tone === "bad" && "bg-overdue-soft text-overdue",
        tone === "info" && "bg-frozen-soft text-frozen",
        tone === "dark" && "bg-iron text-white",
      )}
    >
      {children}
    </span>
  );
}

const avatarTones = ["bg-[#dce9e4] text-[#1d5c43]", "bg-[#e6e3f3] text-[#47408a]", "bg-[#f6e6d6] text-[#8a4b12]", "bg-[#dfe8f2] text-[#2c5476]", "bg-[#f1e0e4] text-[#8a2f48]"];
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const tone = avatarTones[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % avatarTones.length];
  return (
    <span
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", tone)}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx("rounded-[var(--radius-card)] border border-line bg-paper app:rounded-[18px] app:border-transparent", className)}>{children}</section>;
}

export function PanelHead({ title, sub, action }: { title: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div>
        <h2 className="text-[17px] font-bold">{title}</h2>
        {sub && <p className="mt-0.5 text-sm text-ink-3">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

type PageHeadProps = { title: string; sub?: ReactNode; action?: ReactNode };
/** The name of a screen. In the phone app it is the dark top of the screen. */
export const PageHead = (p: PageHeadProps) => (usePhone() && usePathname()?.startsWith("/app") ? <PhoneHead {...p} /> : <WideHead {...p} />);
const PhoneHead = ({ title, sub, action }: PageHeadProps) => (
  <>
    <AppHeader title={title} sub={sub} />
    {action && <div className="mb-4 flex flex-wrap gap-2 [&>*]:flex-1">{action}</div>}
  </>
);
function WideHead({ title, sub, action }: PageHeadProps) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-extrabold leading-[1.08] tracking-[-0.028em] md:text-[32px]">{title}</h1>
        {sub && <p className="mt-1 max-w-[70ch] text-[15px] text-ink-2">{sub}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

function useEscape(onClose: () => void) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
}

type ModalProps = { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number };
/** A window over the page. On a phone it is a sheet that comes up from the bottom. */
export function Modal(p: ModalProps) {
  const phone = usePhone();
  if (!p.open) return null;
  return phone ? <PhoneModal {...p} /> : <WideModal {...p} />;
}
function PhoneModal({ onClose, title, children }: ModalProps) {
  useEscape(onClose);
  return <Sheet onClose={onClose} title={title}>{children}</Sheet>;
}
function WideModal({ onClose, title, children, width = 520 }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEscape(onClose);
  useEffect(() => { ref.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-iron/45 p-0 sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="anim-pop max-h-[92vh] w-full overflow-auto rounded-t-2xl bg-paper shadow-xl sm:rounded-2xl"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-paper px-5 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-3 hover:bg-chalk hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

type DrawerProps = { open: boolean; onClose: () => void; title: ReactNode; /** On a phone only: goes on the dark part under the bar */ hero?: ReactNode; children: ReactNode };
/** A panel at the side. On a phone it is a whole screen that slides in. */
export function Drawer(p: DrawerProps) {
  const phone = usePhone();
  if (!p.open) return null;
  return phone ? <PhoneDrawer {...p} /> : <WideDrawer {...p} />;
}
function PhoneDrawer({ onClose, title, hero, children }: DrawerProps) {
  useEscape(onClose);
  return <PushedScreen onClose={onClose} title={title} hero={hero}>{children}</PushedScreen>;
}
function WideDrawer({ onClose, title, children }: DrawerProps) {
  useEscape(onClose);
  const id = useId(), ref = useRef<HTMLElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-iron/35" onMouseDown={onClose}>
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        className="h-full outline-none w-full max-w-[520px] overflow-auto bg-chalk shadow-2xl"
        style={{ animation: "rise 260ms cubic-bezier(.2,.7,.2,1) both" }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-paper px-5 py-4">
          <div id={id} className="min-w-0">{title}</div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-ink-3 hover:bg-chalk hover:text-ink" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </aside>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "h-10 w-full rounded-[10px] border border-edge bg-paper px-3 text-sm text-ink placeholder:text-ink-3 focus:border-iron focus:outline-none app:h-12 app:rounded-[12px] app:text-base";

export function Toaster() {
  const toasts = useToasts((s) => s.items);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2 app:bottom-[calc(76px+env(safe-area-inset-bottom))] app:left-1/2 app:right-auto app:w-[min(480px,calc(100vw-1.5rem))] app:-translate-x-1/2" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="anim-rise pointer-events-auto flex gap-3 rounded-xl bg-iron p-4 text-white shadow-lg">
          <span
            className={cx("mt-1 size-2 shrink-0 rounded-full", t.tone === "ok" ? "bg-[#4cc38a]" : t.tone === "warn" ? "bg-marigold" : "bg-[#8fb6d8]")}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{t.title}</p>
            {t.body && <p className="mt-0.5 text-[13px] text-white/75">{t.body}</p>}
          </div>
          <button onClick={() => dismissToast(t.id)} className="self-start text-white/60 hover:text-white" aria-label="Dismiss">
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-medium">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-[46ch] text-sm text-ink-3">{body}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[] }) {
  return (
    <div role="tablist" className={cx("inline-flex flex-wrap gap-1 rounded-[12px] border border-line bg-paper p-1 app:flex app:flex-nowrap app:rounded-[14px] app:border-transparent app:overflow-x-auto no-bar", items.length < 4 && "app:[&>*]:flex-1")}>
      {items.map((it) => (
        <button
          key={it.value}
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cx(
            "h-8 rounded-[9px] px-3 text-[13px] font-medium transition-colors app:h-10 app:shrink-0 app:rounded-[11px] app:text-[14px]",
            value === it.value ? "bg-iron text-white" : "text-ink-2 hover:bg-chalk hover:text-ink",
          )}
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}
