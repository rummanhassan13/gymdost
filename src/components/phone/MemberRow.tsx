"use client";
import { Ban, Check } from "lucide-react";
import { memo } from "react";
import { displayPhone, fmtDate, pkr, relDay, timeAgo } from "@/lib/format";
import { feeDue } from "@/lib/members";
import { STATUS_LABEL, type Member, type MemberStatus } from "@/lib/types";
import { Avatar, cx } from "../ui";

const TONE: Record<MemberStatus, string> = { active: "text-paid", due_soon: "text-due", due_today: "text-due", overdue: "text-overdue", frozen: "text-frozen", lapsed: "text-ink-2", archived: "text-ink-2" };
const day = (iso: string, today: string) => fmtDate(iso, { day: "numeric", month: "short", ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
/** What the status is about: since when, until when. People who don't see fees get no fee dates (`dueDate` is missing). */
const since = (m: Member, today: string) =>
  m.status === "frozen" && m.frozenUntil ? `until ${day(m.frozenUntil, today)}`
  : !m.dueDate || m.status === "due_today" || m.status === "archived" ? null
  : m.status === "lapsed" ? `since ${day(m.dueDate, today)}`
  : m.status === "active" ? `due ${day(m.dueDate, today)}`
  : relDay(m.dueDate, today);

/** One member in a list: picture, name, how they stand and what they owe. With `picked` it is a tick box. */
export const MemberRow = memo(function MemberRow({ member: m, today, onTap, picked, say = "fee" }: { member: Member; today: string; onTap: (id: string) => void; picked?: boolean; /** What the second line tells: the fee, how often they come, or their numbers */ say?: "fee" | "visits" | "number" }) {
  const choosing = picked !== undefined, when = since(m, today);
  const visits = `${m.visits30} ${m.visits30 === 1 ? "visit" : "visits"}`;
  const right = m.status === "archived" ? null : m.price === undefined || say === "visits" ? visits : say === "number" ? null : `${pkr(feeDue(m))}${m.credit > 0 ? " left" : ""}`;
  return (
    <button type="button" role={choosing ? "checkbox" : undefined} aria-checked={picked} onClick={() => onTap(m.id)}
      className={cx("flex min-h-[68px] w-full items-center gap-3 px-4 py-2.5 text-left transition-colors active:bg-chalk", picked && "bg-marigold-soft/60")}>
      {choosing ? <span aria-hidden className={cx("flex size-10 shrink-0 items-center justify-center rounded-full border-2", picked ? "border-iron bg-iron text-marigold" : "border-line-strong")}>{picked && <Check size={20} strokeWidth={3} />}</span>
        : <Avatar name={m.name} size={40} />}
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="min-w-0 truncate text-[16px] font-medium leading-snug">{m.name}</span>
          {!m.access && m.status !== "archived" && <Ban size={15} role="img" aria-label="Door paused" className="shrink-0 text-overdue" />}
        </span>
        <span className="mt-0.5 flex items-baseline justify-between gap-3 text-[14px] leading-snug text-ink-3">
          {say === "number" ? <span className="min-w-0 truncate">{m.phone !== undefined && `${displayPhone(m.phone)} · `}Number {m.code}</span> : (
            <span className="min-w-0 truncate">
              <span className={cx("font-medium", TONE[m.status])}><span aria-hidden className="mr-1.5 inline-block size-[7px] rounded-full bg-current align-[1px]" />{STATUS_LABEL[m.status]}</span>
              {say === "visits" || (m.dueDate === undefined && m.status !== "frozen") ? (m.lastVisit ? ` · last here ${timeAgo(m.lastVisit)}` : "") : when && ` · ${when}`}
            </span>
          )}
          {say === "number" ? <span className={cx("shrink-0 font-medium", TONE[m.status])}>{STATUS_LABEL[m.status]}</span> : right && <span className="num shrink-0 text-ink-2">{right}</span>}
        </span>
      </span>
    </button>
  );
});
