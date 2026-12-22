/**
 * What GymDost costs. The website, the calculators, billing and the tests all read this file,
 * so a price change is made here and nowhere else. Invoices already sent keep their amount.
 */
export const PRICING = {
  trialDays: 14,
  /** Flat price a month, for gyms with up to this many active members. */
  starter: { monthly: 2500, maxMembers: 100 },
  /** Price per active member a month. `minimum` stops a small gym paying less here than on Starter. */
  standard: { perMember: 25, minimum: 2500 },
  /** Days to pay after an invoice is made. */
  payWithinDays: 7,
  /** Days after the due date before the gym can only look and export. */
  suspendAfterDays: 10,
  setupVisit: 10_000,
} as const;

export type BillingPlan = "starter" | "standard";
export const PLAN_LABEL: Record<BillingPlan, string> = { starter: "Starter", standard: "Standard" };
/** What Standard has that Starter doesn't. */
export const DOOR_PLANS: readonly BillingPlan[] = ["standard"];

const rupees = (n: number) => `PKR ${n.toLocaleString("en-PK")}`;
export const PRICE_TEXT = {
  starter: `${rupees(PRICING.starter.monthly)} a month for up to ${PRICING.starter.maxMembers} active members`,
  standard: `${rupees(PRICING.standard.perMember)} per active member a month${PRICING.standard.minimum ? `, at least ${rupees(PRICING.standard.minimum)}` : ""}`,
};

/** The price of one month. A Starter gym with too many members is billed on Standard. */
export function monthlyBill(plan: BillingPlan, activeMembers: number): { plan: BillingPlan; amount: number; moved: boolean; door?: boolean } {
  if (plan === "starter" && activeMembers <= PRICING.starter.maxMembers) return { plan, amount: PRICING.starter.monthly, moved: false };
  return { plan: "standard", amount: Math.max(PRICING.standard.minimum, activeMembers * PRICING.standard.perMember), moved: plan === "starter" };
}
/** The price shown by the calculators on the website. */
export const priceFor = (members: number) => monthlyBill("starter", members).amount;
