"use client";
import Link from "next/link";
import { diffDays, todayIn } from "@/lib/dates";
import { useMe } from "./session";

/** What everyone in the gym should know right now: a support visit, an overdue invoice, a trial that ends. A line across the page, or a card in the phone app. */
export function Notice({ card = false }: { card?: boolean }) {
  const me = useMe();
  const sub = me.subscription;
  const left = sub ? diffDays(todayIn(me.gym!.timezone, new Date(sub.trialEndsAt)), me.today) : 0;
  const text =
    me.role === "support" ? "You're looking at this gym as Nafaro support. You can see but not change anything, and the owner can see this visit."
    : me.locked ? me.locked
    : sub?.status === "past_due" ? (me.role === "owner" ? "Your Nafaro invoice is overdue. Pay it under Billing to keep everything running." : "This gym's Nafaro invoice is overdue. The owner can pay it under Billing.")
    : sub?.status === "trialing" && left <= 7 && me.role === "owner" ? (left > 0 ? `Your free trial ends in ${left} ${left === 1 ? "day" : "days"}.` : "Your free trial ends today.")
    : null;
  if (!text) return null;
  return (
    <div className={card ? "mb-4 rounded-[18px] bg-marigold-soft px-4 py-3 text-[14px] leading-snug text-due" : "flex flex-wrap items-center gap-x-3 border-b border-line bg-marigold-soft px-5 py-2 text-[13px] text-due lg:px-8"} role="status">
      <span>{text}</span>{card && " "}
      {me.role === "owner" && <Link href="/app/billing" className="font-medium underline">Open Billing</Link>}
      {me.role === "support" && <Link href="/admin" className="font-medium underline">Back to admin</Link>}
    </div>
  );
}
