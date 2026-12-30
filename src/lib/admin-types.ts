import type { Invoice, SubscriptionStatus } from "./billing-types";
import type { GymSize } from "./leads";
import type { BillingPlan } from "./pricing";
import type { Role } from "./types";

/** Shapes of /api/admin/*. */
export interface AdminGym {
  id: string; name: string; area: string; city: string; createdAt: string; paused: boolean;
  plan: BillingPlan; status: SubscriptionStatus; trialEndsAt: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean;
  members: number; activeMembers: number; ownerName: string | null; ownerPhone: string | null; ownerEmail: string | null;
  lastActivity: string | null; owed: number; lastAmount: number | null; paidEver: boolean;
}
export interface JobHealth {
  lastTick: string | null; clockStopped: boolean;
  jobs: { job: string; startedAt: string | null; finishedAt: string | null; ok: boolean | null; lastOk: string | null; failures24: number; error: string | null }[];
}
export interface AdminOverview {
  gyms: number; trials: number; trialsEnding: number; paying: number; pastDue: number; stopped: number; paused: number; mrr: number;
  waitingInvoices: number; newLeads: number; paymentProblems: number; health: JobHealth;
  /** Claude and Resend: switched on or not, and how the last call since the last restart went. */
  services: { id: "chat" | "receipts" | "email"; on: boolean; last: { at: string; ok: boolean; why: string } | null }[];
}
export interface AdminLogEntry { id: number; at: string; adminName: string; gymName: string | null; action: string; detail: string }
export interface SupportVisit { id: string; adminName: string; reason: string; startedAt: string; expiresAt: string; endedAt: string | null }
export interface AdminGymDetail extends AdminGym {
  slug: string; timezone: string; suspendedReason: string; cancelReason: string; currentPeriodStart: string | null; activeNow: number; emailReady: boolean;
  staff: { id: string; name: string; role: Role; active: boolean; joined: boolean; phone: string | null; email: string | null; twoStep: boolean; lastActive: string | null }[];
  invoices: Invoice[]; visits: SupportVisit[]; log: AdminLogEntry[];
  devices: { name: string; model: string; active: boolean; lastSeenAt: string | null }[];
}
export interface AdminInvoice extends Invoice { gymId: string; gym: string; submittedName: string | null }
export interface PaymentProblem { provider: string; eventId: string; gym: string | null; number: string | null; amount: number; expected: number | null; paymentRef: string; outcome: string; receivedAt: string }
export interface Lead { id: string; name: string; gym: string; phone: string; email: string; city: string; members: GymSize | ""; note: string; source: string; status: "new" | "contacted" | "won" | "lost"; createdAt: string }
