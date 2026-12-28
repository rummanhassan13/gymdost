/**
 * What Nafaro costs. The website, the calculators, billing and the tests all read this file,
 * so a price change is made here and nowhere else. Invoices already sent keep their amount.
 */
export const PRICING = {
  trialDays: 14,
  /** Flat prices a month. A gym is on the smallest plan its active members fit in. Above `large` the team agrees a price; until then Large is billed. */
  starter: { monthly: 4500, maxMembers: 150 },
  standard: { monthly: 8500, maxMembers: 300 },
  large: { monthly: 13_500, maxMembers: 1000 },
  /** Added to Starter each month while a door machine is switched on. The door is included in the other plans. */
  starterDoor: 2000,
  /** A paying gym stays at least this many months, counted from its first invoice. */
  minMonths: 6,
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
  door: `Working with your gym's fingerprint door is included in Standard and Large, and costs ${rupees(PRICING.starterDoor)} a month more on Starter`,
  machine: `${rupees(PRICING.machineSetup)} once`,
};

/** The price of one month for a gym of this size, with or without a door machine. */
export function monthlyBill(activeMembers: number, door = false): { plan: BillingPlan; amount: number; doorFee: number } {
  const plan = PLANS.find((p) => activeMembers <= PRICING[p].maxMembers) ?? "large";
  const doorFee = door && plan === "starter" ? PRICING.starterDoor : 0;
  return { plan, amount: PRICING[plan].monthly + doorFee, doorFee };
}
/** The price shown by the calculators on the website. */
export const priceFor = (members: number, door = false) => monthlyBill(members, door).amount;
