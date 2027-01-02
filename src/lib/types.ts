/** Shapes the API sends and the screens use. Dates are "YYYY-MM-DD", times are ISO strings, money is whole PKR. */
export const ROLES = ["owner", "manager", "receptionist", "trainer"] as const;
export type Role = (typeof ROLES)[number];
export type Lang = "en" | "roman" | "ur";
export type PayMethod = "cash" | "raast" | "wallet" | "bank" | "card";
export type MemberStatus = "active" | "due_soon" | "due_today" | "overdue" | "frozen" | "lapsed" | "archived";
export type TemplateKey = "before" | "today" | "overdue" | "confirmed" | "partial";

export interface Plan { id: string; name: string; price: number; months: number; active: boolean; sort: number; members?: number }

export interface Member {
  id: string;
  code: number; // number on the door device
  name: string;
  phone: string | null; // +92XXXXXXXXXX
  gender: "M" | "F" | null;
  planId: string;
  planName: string;
  planMonths: number;
  price: number; // this member's fee per cycle (own price if set, else the plan's)
  customPrice: number | null;
  trainerId: string | null;
  joinDate: string;
  dueDate: string;
  anchorDay: number;
  credit: number; // part payment waiting; negative = still owes
  frozenFrom: string | null;
  frozenUntil: string | null; // last frozen day
  overrideUntil: string | null;
  optIn: boolean;
  lang: Lang;
  notes: string;
  status: MemberStatus;
  access: boolean;
  accessReason: string | null;
  visits30: number;
  lastVisit: string | null;
  lastReminder: { template: TemplateKey; status: MessageStatus; at: string } | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  receiptNo: number;
  memberId: string;
  memberName: string;
  planName: string;
  price: number;
  amount: number;
  discount: number;
  method: PayMethod;
  ref: string | null;
  paidAt: string;
  recordedName: string;
  source: "desk" | "inbox" | "import";
  cycles: number;
  periodFrom: string;
  periodTo: string;
  creditAfter: number;
  status: "confirmed" | "reversed";
  reverseReason: string | null;
  reversedName: string | null;
  reversedAt: string | null;
}

export type MessageStatus = "todo" | "opened" | "queued" | "sending" | "sent" | "delivered" | "read" | "failed" | "skipped" | "received";
export interface Message {
  id: string;
  memberId: string | null;
  memberName: string | null;
  template: TemplateKey | null;
  lang: Lang | null;
  phone: string;
  body: string;
  status: MessageStatus;
  error: string | null;
  automatic: boolean;
  createdBy: string;
  createdAt: string;
  sentAt: string | null;
}

export type ApprovalKind = "freeze" | "extend" | "override" | "accept_short";
export interface Approval {
  id: string;
  kind: ApprovalKind;
  memberId: string;
  memberName: string;
  payload: { days?: number; amount?: number; method?: PayMethod; ref?: string };
  reason: string;
  requestedName: string;
  status: "pending" | "approved" | "rejected";
  decidedName: string | null;
  createdAt: string;
  decidedAt: string | null;
  /** What the person who decided wrote back. */
  decisionNote?: string;
  /** The member as they are now, to decide on (GET /api/approvals). */
  memberStatus?: MemberStatus;
  memberDue?: string;
  memberFee?: number;
}

export interface AuditEntry { id: number; at: string; actor: string; action: string; detail: string }
export interface Staff { id: string; userId: string; name: string; role: Role; phone: string | null; email: string | null; active: boolean; twoStep: boolean; joined: boolean; lastActive: string | null }

export interface Gym {
  id: string; slug: string; name: string; area: string; city: string; timezone: string; ownerPhone: string | null;
  raastId: string; accountTitle: string; defaultLang: Lang; graceDays: number;
  remindDaysBefore: number; remindOnDay: boolean; remindDaysAfter: number; remindTime: string; autoReminders: boolean;
  waMode: "click" | "shared" | "own"; dailySummary: boolean; dailySummaryTime: string;
}

/** What the app shell knows about who is signed in (GET /api/me). */
export interface Me {
  user: { id: string; name: string; email: string | null; phone: string | null; totpEnabled: boolean; isPlatformAdmin: boolean };
  gym: Gym | null;
  role: Role | "support" | null;
  staffId: string | null;
  today: string; // in the gym's time zone
  gyms: { id: string; name: string; role: Role }[];
  /** Signed up, but Nafaro hasn't activated the gym yet or turned it down. Null once there is a gym to open. */
  waiting: { gym: string; state: "waiting" | "declined" } | null;
  subscription: { plan: "starter" | "standard" | "large"; status: "trialing" | "active" | "past_due" | "suspended" | "cancelled"; trialEndsAt: string } | null;
  locked: string | null;
  pendingInbox: number;
  pendingApprovals: number;
  toSend: number;
}

/** What each role may do. The database enforces the same limits; this drives buttons and menus. */
export const CAN = {
  members: ["owner", "manager", "receptionist"],
  payments: ["owner", "manager", "receptionist"],
  inbox: ["owner", "manager", "receptionist"],
  override: ["owner", "manager"], // extend, freeze, open the door for 24 hours, accept a short payment
  totals: ["owner", "manager"], // revenue totals, audit trail, exports
  reverse: ["owner"],
  plans: ["owner", "manager"],
  devices: ["owner", "manager"],
  admin: ["owner"], // staff, billing, WhatsApp settings, gym profile
} satisfies Record<string, Role[]>;
export const can = (role: Role | "support" | null | undefined, what: keyof typeof CAN) => !!role && (CAN[what] as string[]).includes(role);

export const METHOD_LABEL: Record<PayMethod, string> = { cash: "Cash", raast: "Raast", wallet: "Mobile wallet", bank: "Bank transfer", card: "Card" };
export const STATUS_LABEL: Record<MemberStatus, string> = { active: "Active", due_soon: "Due soon", due_today: "Due today", overdue: "Overdue", frozen: "Frozen", lapsed: "Lapsed", archived: "Left" };
export const ROLE_LABEL: Record<Role | "support", string> = { owner: "Owner", manager: "Manager", receptionist: "Receptionist", trainer: "Trainer", support: "Nafaro support" };
