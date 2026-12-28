"use client";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Avatar, cx } from "@/components/ui";

/** A person whose fee needs attention: tap them to open, tap a round button to do it. For inside a `ul`. Rows out of sight cost nothing to draw. */
export function PersonRow({ name, mark, avatar, line, note, onOpen, children }: { name: string; /** A sign right after the name */ mark?: ReactNode; avatar?: boolean; line: ReactNode; note?: ReactNode; onOpen: () => void; /** Round buttons */ children?: ReactNode }) {
  return (
    <li className="flex items-center gap-2 pr-3 [contain-intrinsic-size:auto_80px] [content-visibility:auto]">
      <button type="button" onClick={onOpen} className="flex min-h-[68px] min-w-0 flex-1 items-center gap-3 self-stretch py-3 pl-4 text-left transition-colors active:bg-chalk">
        {avatar && <Avatar name={name} size={40} />}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-[16px] font-medium leading-snug"><span className="truncate">{name}</span>{mark}</span>
          <span className="mt-0.5 block text-[14px] leading-snug text-ink-2">{line}</span>
          {note && <span className="mt-0.5 block text-[13px] leading-snug text-ink-3">{note}</span>}
        </span>
      </button>
      {children}
    </li>
  );
}

export function RoundAction({ label, tone = "plain", ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & { label: string; tone?: "plain" | "wa" }) {
  return <button type="button" aria-label={label} {...rest} className={cx("flex size-11 shrink-0 items-center justify-center rounded-full transition-transform active:scale-90 disabled:opacity-35", tone === "wa" ? "bg-paid-soft text-wa" : "bg-chalk text-ink")} />;
}

/** Words that stay on one line, so a long line breaks between facts and not inside one. */
export const Whole = ({ children, className }: { children: ReactNode; className?: string }) => <span className={cx("whitespace-nowrap", className)}>{children}</span>;
