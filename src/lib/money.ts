import type { Approval, AuditEntry, MemberStatus, Payment, PayMethod, TemplateKey } from "./types";

/** Shapes of the money API: ledger, Today and audit trail. */
export interface LedgerRow extends Payment { memberCode: number; memberPhone: string | null; recordedAt: string; creditBefore: number }
export interface CashDay { date: string; staff: string; amount: number; count: number; reversedAmount: number; reversedCount: number }
export interface LedgerTotals {
  amount: number; count: number; reversedAmount: number; reversedCount: number;
  byMethod: { method: PayMethod; amount: number; count: number }[];
  /** Cash taken, per day and staff member, newest day first. */
  cash: CashDay[];
  /** Confirmed money for each day that has a payment on this page: the whole day, whatever is being searched for. */
  days: { date: string; amount: number; count: number }[];
}
export interface Ledger {
  rows: LedgerRow[]; total: number; page: number; pages: number; month: string;
  /** People who recorded something in this period, for the filter. */
  staff: { id: string; name: string }[];
  /** Null for a receptionist. */
  totals: LedgerTotals | null;
}
export interface ReceiptView { payment: LedgerRow; gym: { name: string; area: string; city: string; phone: string | null } }
export interface AuditPage { rows: AuditEntry[]; next: number | null }

export interface NudgeMember { id: string; name: string; status: MemberStatus; dueDate: string; owed: number; access: boolean; canMessage: boolean; lastReminder: { template: TemplateKey; status: string; at: string } | null }
export interface SetupStep { key: "raast" | "plans" | "members" | "door" | "qr"; done: boolean }
export interface Dashboard {
  /** Null for a receptionist, like everything else marked "totals". */
  money: { collected: number; outstanding: number; outstandingCount: number; expected: number } | null;
  paidToday: number;
  inbox: { pending: number; clean: number; flagged: number; amount: number | null };
  members: { active: number; frozen: number; dueWeek: number; dueToday: number; overdue: number; paused: number; quiet: number | null };
  nudge: { rows: NudgeMember[]; total: number };
  checkins: { today: number; blocked: number; hour: number; counts: number[]; usual: number[] };
  /** Totals: tonight's message to the owner. */
  summary: { text: string; time: string; on: boolean } | null;
  requests: Approval[];
  /** Totals. */
  audit: AuditEntry[] | null;
  /** Only for a new gym's owner or manager. */
  setup: SetupStep[] | null;
}
