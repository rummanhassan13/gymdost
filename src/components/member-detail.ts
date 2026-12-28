"use client";
import { useState } from "react";
import { act, api, useApi } from "@/lib/api";
import { fmtDateTime, pkr } from "@/lib/format";
import { feeDue, messageText, nDays } from "@/lib/members";
import type { Approval, Lang, Member, Message, Payment, Staff } from "@/lib/types";
import type { ActionKind } from "./member-actions";
import { useCan, useCanWrite, useMe } from "./session";

/* What the panel at the side and the phone's screen both need to show one member. */

export interface Checkin { id: string; at: string; method: string; result: "allowed" | "blocked" | "unknown"; reason: string | null }
export interface MemberEvent { id: string; kind: string; days: number | null; detail: string; actor: string; at: string }
export interface MemberDetail { member: Member; payments: Payment[]; messages: Message[]; checkins: Checkin[]; events: MemberEvent[]; requests: Approval[] }
/** Which window is open over the member. */
export type Open = { is: "pay" } | { is: "remind" } | { is: "edit" } | { is: "more" } | { is: "unfreeze" } | { is: "action"; kind: ActionKind } | { is: "reverse"; payment: Payment } | null;

const BY: Record<string, string> = { fingerprint: "by fingerprint", face: "by face", card: "by card", pin: "with a PIN", qr: "by QR code", desk: "at the desk" };
const eventText = (e: MemberEvent) => {
  const days = nDays(e.days ?? 0);
  const what = { joined: "Joined", freeze: `Frozen for ${days}`, unfreeze: `Freeze ended early, ${days} not used`, extend: `Extended by ${days}`, override: "Let in for 24 hours", plan: "Plan changed", archive: "Left the gym", restore: "Came back", import: "Imported" }[e.kind] ?? e.kind;
  return `${what}${e.detail ? `: ${e.detail}` : ""} · ${e.actor}`;
};
/** Messages, visits and changes in one list, newest first. */
export const activityOf = (d: MemberDetail) => [
  ...d.messages.map((x) => ({ id: x.id, at: x.sentAt ?? x.createdAt, kind: "message" as const, text: messageText(x) })),
  ...d.checkins.map((c) => ({ id: c.id, at: c.at, kind: c.result === "allowed" ? "in" as const : "stopped" as const, text: c.result === "allowed" ? `Checked in ${BY[c.method] ?? ""}` : `Turned away${c.reason ? `: ${c.reason}` : ""}` })),
  ...d.events.map((e) => ({ id: e.id, at: e.at, kind: "event" as const, text: eventText(e) })),
].sort((a, b) => b.at.localeCompare(a.at));

/** What stands out about the fee and the door, as whole sentences. */
export const creditText = (m: Member) =>
  m.credit > 0 ? `${pkr(m.credit)} already paid towards the next fee, ${pkr(feeDue(m))} left`
  : m.credit < 0 ? `${pkr(-m.credit)} still owed from before, ${pkr(feeDue(m))} in total` : null;
export const overrideText = (m: Member) => (m.access && m.accessReason && m.overrideUntil ? `Opened by staff until ${fmtDateTime(m.overrideUntil)}` : null);

/** What the signed-in person may do with this member, and the actions that need no window. */
export function useMemberDo(d: MemberDetail) {
  const m = d.member;
  const trainerView = useMe().role === "trainer";
  const boss = useCan("override"), desk = useCan("members"), canPay = useCan("payments"), canReverse = useCan("reverse");
  const canWrite = useCanWrite();
  const [busy, setBusy] = useState(false);
  const { data: staff } = useApi<Staff[]>(!trainerView && m.trainerId ? "/api/staff" : null);
  const run = async (action: "unfreeze" | "restore", ok: { title: string; body?: string }) => {
    setBusy(true);
    await act(() => api.post(`/api/members/${m.id}/action`, { action }), ok);
    setBusy(false);
  };
  return {
    trainerView, boss, desk, canPay, canReverse, canWrite, busy, left: m.status === "archived",
    waiting: (kind: Approval["kind"]) => d.requests.some((r) => r.kind === kind),
    noMessages: !m.phone ? "No phone number" : !m.optIn ? "They haven't agreed to WhatsApp messages" : undefined,
    trainerName: staff?.find((s) => s.id === m.trainerId)?.name ?? "…",
    restore: () => run("restore", { title: `${m.name} is back`, body: "Take a payment to start their membership again." }),
    unfreeze: () => run("unfreeze", { title: "Freeze ended", body: "The days that weren't used were taken back off the due date." }),
    setLang: (lang: string) => act(() => api.patch(`/api/members/${m.id}`, { lang: lang as Lang }), { title: "Message language saved" }),
  };
}
export type MemberDo = ReturnType<typeof useMemberDo>;
