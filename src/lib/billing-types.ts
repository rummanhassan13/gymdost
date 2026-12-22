import type { BillingPlan } from "./pricing";
import type { Me } from "./types";

/** Shapes of /api/billing and the printable invoice. */
export type SubscriptionStatus = NonNullable<Me["subscription"]>["status"];
export type InvoiceStatus = "open" | "submitted" | "paid" | "void";
export interface Invoice {
  id: string; number: string; plan: BillingPlan;
  periodStart: string;
  periodEnd: string; // the first day of the next month, so not included
  activeMembers: number; amount: number; status: InvoiceStatus;
  issuedAt: string; dueDate: string;
  method: string | null; ref: string | null; submittedAt: string | null; sentBackReason: string;
  paidAt: string | null; note: string; testMoney: boolean;
}
export interface BillingView {
  plan: BillingPlan; nextPlan: BillingPlan | null; status: SubscriptionStatus; pausedReason: string | null;
  trialEndsAt: string; trialDaysLeft: number | null;
  periodStart: string | null; periodEnd: string | null; cancelAtPeriodEnd: boolean;
  activeMembers: number;
  /** `door`: on Standard because a door machine is switched on. */
  estimate: { plan: BillingPlan; amount: number; moved: boolean; door?: boolean; on: string } | null;
  invoices: Invoice[];
  payTo: { configured: boolean; bank: string; title: string; account: string; iban: string; raast: string };
  online: { label: string; test: boolean } | null;
}
export const SUB_LABEL: Record<SubscriptionStatus, string> = { trialing: "Free trial", active: "Active", past_due: "Payment late", suspended: "Stopped", cancelled: "Ended" };
export const INVOICE_LABEL: Record<InvoiceStatus, string> = { open: "To pay", submitted: "Being checked", paid: "Paid", void: "Cancelled" };
