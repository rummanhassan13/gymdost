import "server-only";
import { createHmac, hkdfSync } from "node:crypto";
import { now } from "../clock";
import { randomToken, safeEqual } from "../crypto";
import { env } from "../env";
import { AppError } from "../errors";

/** One message from a payment company about one invoice, after its signature was checked. */
export interface BillingEvent {
  /** The company's own id for this message. The same id twice is handled once. */
  eventId: string;
  kind: "paid" | "other";
  /** Our invoice id, given to the company when the payment was started. */
  invoiceId: string;
  /** Whole rupees that arrived. */
  amount: number;
  currency: string;
  paymentRef: string;
}

/**
 * An online payment company. To add one (Safepay, for example): write a file that implements this,
 * return it from `onlineProvider()` when its keys are set, and point its webhook at
 * /api/billing/webhook/<name>. Nothing else in billing changes.
 */
export interface BillingProvider {
  name: string;
  /** Shown on the pay button. */
  label: string;
  /** True when no real money moves. Screens and invoices say so. */
  test: boolean;
  /** Starts a payment and returns the address to send the owner to. */
  startPayment(i: { invoiceId: string; number: string; amount: number; returnUrl: string }): Promise<{ url: string }>;
  /** Checks the signature and reads the message. Throws AppError 401 when it isn't genuine. */
  readWebhook(rawBody: string, headers: Headers): BillingEvent;
}

/* ---------- pretend payments, for tests and development ---------- */
const testKey = () => Buffer.from(hkdfSync("sha256", env.appSecret, "gymdost", "test-billing", 32));
export const signTestWebhook = (body: string, at: number) => createHmac("sha256", testKey()).update(`${at}.${body}`).digest("hex");

/**
 * Test money exists only when all of this is true: the app's own address is this computer over plain http,
 * it doesn't run on Vercel, and it is a development server or has the test clock on. A real site has a
 * public https address, so no single setting can turn this on there.
 */
export const testMoneyAllowed = () =>
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(env.appUrl) && !process.env.VERCEL && (process.env.NODE_ENV !== "production" || env.testClock);

const testProvider: BillingProvider = {
  name: "test",
  label: "Pay with test money",
  test: true,
  async startPayment(i) {
    return { url: `/app/billing/test-payment?invoice=${i.invoiceId}` };
  },
  readWebhook(raw, headers) {
    const at = Number(headers.get("x-test-timestamp"));
    if (!at || !safeEqual(headers.get("x-test-signature") ?? "", signTestWebhook(raw, at))) throw new AppError("bad_signature", "The signature is wrong.", 401);
    if (Math.abs(now().getTime() / 1000 - at) > 300) throw new AppError("bad_signature", "This message is too old.", 401);
    return JSON.parse(raw) as BillingEvent;
  },
};
/** What the pretend payment page sends, signed the way a real company would. */
export function testWebhook(i: { invoiceId: string; amount: number; eventId?: string }) {
  const at = Math.floor(now().getTime() / 1000);
  const body = JSON.stringify({ eventId: i.eventId ?? `evt_${randomToken(12)}`, kind: "paid", invoiceId: i.invoiceId, amount: i.amount, currency: "PKR", paymentRef: `test_${randomToken(9)}` } satisfies BillingEvent);
  return { body, headers: new Headers({ "x-test-timestamp": String(at), "x-test-signature": signTestWebhook(body, at) }) };
}

/** The online company in use, or null while only bank transfer works. */
export function onlineProvider(): BillingProvider | null {
  return testMoneyAllowed() ? testProvider : null;
}

/* ---------- where owners send a bank transfer ---------- */
export interface PayTo { configured: boolean; bank: string; title: string; account: string; iban: string; raast: string }
export function payTo(): PayTo {
  const v = (k: string) => (process.env[k] ?? "").trim();
  const p = { bank: v("BILLING_BANK"), title: v("BILLING_ACCOUNT_TITLE"), account: v("BILLING_ACCOUNT_NUMBER"), iban: v("BILLING_IBAN"), raast: v("BILLING_RAAST_ID") };
  return { configured: !!p.title && !!(p.account || p.iban || p.raast), ...p };
}
