import type { Lang, MemberStatus, PayMethod } from "./types";

/** Payment screenshots: shapes shared by the server, the inbox and the member's fee page. */
export type InboxMethod = Extract<PayMethod, "raast" | "wallet" | "bank">;
export const INBOX_METHODS: InboxMethod[] = ["raast", "wallet", "bank"];

export const INBOX_FLAGS = [
  "used", "used_reversed", "similar_id", "sent_before", "same_image", "failed", "wrong_account", "short", "more", "old", "future", "other_sender", "unknown_sender", "unreadable",
] as const;
export type InboxFlag = (typeof INBOX_FLAGS)[number];

/** What each warning means. "stop" blocks confirming, "bad" and "warn" ask for a second look. */
export const FLAG_TEXT: Record<InboxFlag, { title: string; body: string; tone: "stop" | "bad" | "warn" }> = {
  used: { title: "Already used", body: "This transaction ID was already used for a confirmed payment. It is likely the same screenshot sent again.", tone: "stop" },
  used_reversed: { title: "Used before, then reversed", body: "This transaction ID belongs to a payment the owner reversed. Find out why before using it again.", tone: "bad" },
  similar_id: { title: "Almost the same ID", body: "The transaction ID is nearly the same as one already used. Compare it with the picture, letter by letter.", tone: "bad" },
  sent_before: { title: "ID sent more than once", body: "Another screenshot in the inbox has this transaction ID. Only one of them can be a real payment.", tone: "bad" },
  same_image: { title: "Same picture again", body: "Exactly this picture is already in the inbox.", tone: "bad" },
  failed: { title: "Payment didn't go through", body: "The receipt says the payment failed or is still waiting.", tone: "bad" },
  wrong_account: { title: "Paid to someone else?", body: "The name or number paid to doesn't look like your gym's account.", tone: "bad" },
  short: { title: "Amount is short", body: "The amount is less than what is due.", tone: "warn" },
  more: { title: "Amount is higher", body: "The amount is more than what is due. The extra is kept for the next fee.", tone: "warn" },
  old: { title: "Old receipt", body: "The payment on this receipt was made more than 3 days before it was sent.", tone: "warn" },
  future: { title: "Date is in the future", body: "The date on the receipt hasn't come yet. Correct it if it was read wrong.", tone: "bad" },
  other_sender: { title: "Different name", body: "The name of the person who paid isn't this member's name. Family often pays, but check it.", tone: "warn" },
  unknown_sender: { title: "Unknown sender", body: "This couldn't be matched to one of your members. Pick who it is for.", tone: "warn" },
  unreadable: { title: "Couldn't read it", body: "Type the amount and transaction ID from the picture.", tone: "warn" },
};
export const blocks = (flags: InboxFlag[]) => flags.some((f) => FLAG_TEXT[f].tone === "stop");

export interface InboxMember { id: string; name: string; code: number; planName: string; months: number; price: number; credit: number; due: number; dueDate: string; anchorDay: number; status: MemberStatus; lang: Lang; optIn: boolean; archived: boolean }
export interface InboxItem {
  id: string;
  fileId: string | null;
  via: "whatsapp" | "link" | "desk";
  fromName: string;
  fromPhone: string | null;
  note: string;
  receivedAt: string;
  readStatus: "waiting" | "reading" | "done" | "failed";
  readBy: "text" | "ai" | "hand" | null;
  method: InboxMethod | null;
  amount: number | null;
  paidOn: string | null;
  txnId: string | null;
  senderName: string | null;
  toAccount: string | null;
  confidence: number | null;
  edited: boolean;
  member: InboxMember | null;
  matchReason: string | null;
  flags: InboxFlag[];
  /** Whose payment already has this transaction ID, or one that looks like it. */
  usedFor: string | null;
  /** People it could be, best first, when nobody was matched. */
  suggestions: { id: string; name: string; due: number; reason: string }[];
  status: "pending" | "confirmed" | "rejected";
  payment: { receiptNo: number; amount: number; reversed: boolean } | null;
  rejectReason: string | null;
  resolvedName: string | null;
  resolvedAt: string | null;
}
/** Read, matched to a member and without a warning. */
export const looksClean = (i: Pick<InboxItem, "status" | "readStatus" | "member" | "flags">) => i.status === "pending" && (i.readStatus === "done" || i.readStatus === "failed") && !!i.member && i.flags.length === 0;
export interface InboxList { items: InboxItem[]; pending: number; next: string | null }

/** Ready-made reasons for turning a screenshot down. The member sees them on the fee page, in their language. */
export const REJECT_REASONS = ["This screenshot was already used", "The amount doesn't match", "This wasn't paid to the gym", "The picture can't be read", "The money hasn't arrived"] as const;

/* ---------- the member's fee page ---------- */
export interface FeePage {
  gym: string;
  firstName: string;
  lang: Lang;
  due: number;
  dueDate: string;
  state: "paid" | "soon" | "today" | "late";
  raastId: string;
  accountTitle: string;
  /** False when the gym can't take screenshots right now. */
  open: boolean;
  sent: { at: string; status: "received" | "confirmed" | "rejected" | "cancelled"; reason: string | null }[];
}

export const MAX_UPLOAD = 6 * 1024 * 1024;
