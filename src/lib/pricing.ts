/**
 * What Nafaro costs. The website, the calculators, billing and the tests all read this file,
 * so a price change is made here and nowhere else. Invoices already sent keep their amount.
 */
export const PRICING = {
  /** Counted from the moment Nafaro's team activates a new gym, not from sign-up. */
  trialDays: 3,
  /** Flat prices a month. A gym is on the smallest plan its active members fit in. Above `large` the team agrees a price; until then Large is billed. */
  starter: { monthly: 4500, maxMembers: 150 },
  standard: { monthly: 8500, maxMembers: 300 },
  large: { monthly: 13_500, maxMembers: 1000 },
  /** Days to pay after an invoice is made. */
  payWithinDays: 7,
  /** Days after the due date before the gym can only look and export. */
  suspendAfterDays: 10,
  /** Once, only when our team visits to connect Nafaro to a fingerprint machine and lock the gym already has installed. The visit, the software set-up and the training are free. */
  machineSetup: 10_000,
} as const;

export type BillingPlan = "starter" | "standard" | "large";
/** Smallest first. */
export const PLANS: readonly BillingPlan[] = ["starter", "standard", "large"];
export const PLAN_LABEL: Record<BillingPlan, string> = { starter: "Starter", standard: "Standard", large: "Large" };

const n = (x: number) => x.toLocaleString("en-PK");
const rupees = (x: number) => `PKR ${n(x)}`;
export const PRICE_TEXT = {
  starter: `${rupees(PRICING.starter.monthly)} a month for up to ${PRICING.starter.maxMembers} active members`,
  standard: `${rupees(PRICING.standard.monthly)} a month for ${PRICING.starter.maxMembers + 1} to ${PRICING.standard.maxMembers} active members`,
  large: `${rupees(PRICING.large.monthly)} a month for ${PRICING.standard.maxMembers + 1} to ${n(PRICING.large.maxMembers)} active members`,
  door: "Working with your gym's fingerprint door is included in every plan",
  machine: `${rupees(PRICING.machineSetup)} once`,
};

/** The price of one month for a gym of this size. */
export function monthlyBill(activeMembers: number): { plan: BillingPlan; amount: number } {
  const plan = PLANS.find((p) => activeMembers <= PRICING[p].maxMembers) ?? "large";
  return { plan, amount: PRICING[plan].monthly };
}
/** The price shown by the calculators on the website. */
export const priceFor = (members: number) => monthlyBill(members).amount;
