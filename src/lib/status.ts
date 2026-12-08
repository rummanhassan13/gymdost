import { daysBetween, parseDate, startOfDay } from "./format";
import type { Member } from "./types";

export type MemberStatus = "active" | "due_soon" | "due_today" | "overdue" | "frozen" | "lapsed";

export const STATUS_LABEL: Record<MemberStatus, string> = {
  active: "Active",
  due_soon: "Due soon",
  due_today: "Due today",
  overdue: "Overdue",
  frozen: "Frozen",
  lapsed: "Lapsed",
};

/** Lapsed = more than 30 days overdue: treated as a former member for win-back. */
export function memberStatus(m: Member, now = new Date()): MemberStatus {
  if (m.frozenUntil && startOfDay(parseDate(m.frozenUntil)) >= startOfDay(now)) return "frozen";
  const d = daysBetween(m.renewalDate, now);
  if (d < -30) return "lapsed";
  if (d < 0) return "overdue";
  if (d === 0) return "due_today";
  if (d <= 7) return "due_soon";
  return "active";
}

/** Whether the door should open for this member (grace period applies to overdue). */
export function shouldHaveAccess(m: Member, graceDays: number, now = new Date()) {
  const s = memberStatus(m, now);
  if (s === "frozen" || s === "lapsed") return false;
  if (s === "overdue") return daysBetween(m.renewalDate, now) >= -graceDays;
  return true;
}
