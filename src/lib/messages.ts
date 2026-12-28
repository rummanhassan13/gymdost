import type { Lang, Message, TemplateKey } from "./types";
import { TEMPLATE_LABEL } from "./templates";

/** Shapes of the message API. */
export type AnyTemplate = TemplateKey | "summary";
export const messageLabel = (t: AnyTemplate | null) => (t === "summary" ? "Evening summary" : t ? TEMPLATE_LABEL[t] : "Message");

/** A message waiting to be sent, worded from today's data. */
export interface SendItem {
  id: string;
  memberId: string | null;
  memberName: string | null;
  template: AnyTemplate;
  lang: Lang;
  phone: string;
  body: string;
  /** Opens WhatsApp with this text. */
  url: string;
  /** Fingerprint of number and text, so the server can tell if they changed after they were shown. */
  rev: string;
  automatic: boolean;
  createdBy: string;
  createdAt: string;
  /** A colleague has this one on screen. */
  takenBy: string | null;
  /** The last message to this number couldn't be sent. */
  badNumber: boolean;
}
export interface ToSend { items: SendItem[]; summary: SendItem | null }
export interface NextResult { item: SendItem | null; left: number }
export interface HistoryItem extends Omit<Message, "template"> { template: AnyTemplate | null; actedName: string | null; actedAt: string | null }
export interface History { items: HistoryItem[]; next: string | null }
export interface Counts { toSend: number; openedToday: number; openedMonth: number; failedMonth: number }
export interface Reach { agreed: number; notAgreed: { id: string; name: string; phone: string | null }[]; noPhone: { id: string; name: string }[] }

export type SkipReason = "not_agreed" | "no_phone" | "frozen" | "left" | "nothing_due" | "doesnt_fit";
export interface Preview {
  items: { memberId: string; name: string; template: TemplateKey; lang: Lang; body: string; url: string; rev: string; lastReminderAt: string | null }[];
  skipped: { memberId: string; name: string; reason: SkipReason }[];
}
export interface RemindResult { added: number; already: number; skipped: number; ids: string[] }
export interface Wording { key: TemplateKey; lang: Lang; body: string; custom: boolean }
