export type Role = "owner" | "receptionist";
export type Lang = "en" | "roman" | "ur";
export type WaMode = "click" | "shared" | "own";
export type PayMethod = "cash" | "raast" | "wallet" | "bank" | "card";

export interface Plan {
  id: string;
  name: string;
  price: number; // PKR per cycle
  months: number;
}

export interface Member {
  id: string;
  code: string; // device user ID / member number
  name: string;
  phone: string; // +92XXXXXXXXXX
  gender: "M" | "F";
  planId: string;
  joinDate: string; // ISO date
  renewalDate: string; // next due date, ISO date
  frozenUntil?: string;
  optIn: boolean;
  lang: Lang;
  notes?: string;
  visits30: number;
  lastVisit?: string; // ISO datetime
  deviceEnabled: boolean;
}

export interface Payment {
  id: string;
  memberId: string;
  amount: number;
  method: PayMethod;
  ref?: string;
  at: string; // ISO datetime
  recordedBy: string;
  source: "desk" | "inbox";
  status: "confirmed" | "reversed";
  reverseReason?: string;
  periodFrom: string;
  periodTo: string;
}

export type InboxFlag = "duplicate" | "amount_mismatch" | "unknown_number" | "old_date";

export interface InboxItem {
  id: string;
  fromPhone: string;
  fromName: string;
  receivedAt: string;
  memberId?: string; // best match
  matchReason?: string;
  receipt: {
    kind: "Raast transfer" | "Mobile wallet" | "Bank transfer (IBFT)";
    amount: number;
    paidOn: string; // ISO datetime on the receipt
    txnId: string;
    senderName: string;
    toAccount: string;
  };
  confidence: number; // 0..1
  flags: InboxFlag[];
  status: "pending" | "confirmed" | "rejected";
  resolvedBy?: string;
  rejectReason?: string;
}

export interface Checkin {
  id: string;
  memberId: string;
  at: string;
  method: "fingerprint" | "qr";
  result: "allowed" | "blocked";
  reason?: string;
}

export type TemplateKey = "before" | "today" | "overdue" | "confirmed";

export interface MessageLog {
  id: string;
  memberId: string;
  template: TemplateKey;
  lang: Lang;
  channel: WaMode;
  at: string;
  status: "queued" | "sent" | "delivered" | "read" | "replied" | "failed" | "opened";
  costPKR: number;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

export interface Staff {
  id: string;
  name: string;
  role: "Owner" | "Manager" | "Receptionist" | "Trainer";
  phone: string;
  twoStep: boolean;
  lastActive: string;
}

export interface Settings {
  gymName: string;
  area: string;
  raastId: string;
  ownerName: string;
  ownerPhone: string;
  waMode: WaMode;
  ownNumber?: string;
  ownNumberStatus: "not_connected" | "connected";
  sharedNumberStatus: "approved";
  defaultLang: Lang;
  rules: { daysBefore: number; onDay: boolean; daysAfter: number };
  graceDays: number;
  device: { model: string; serial: string; status: "online" | "offline"; lastSeen: string; firmware: string };
  dailySummary: boolean;
  dailySummaryTime: string;
}
