import "server-only";
import { withSystem } from "../db";
import { logError } from "../errors";
import { advance, deliver } from "../services/billing";

/** Invoices, late payment and cancellations for every gym. Safe to run twice; see `advance`. */
export async function run(): Promise<Record<string, unknown>> {
  const gyms = await withSystem((tx) => tx`select gym_id from subscriptions where status not in ('cancelled','trialing') or (status = 'trialing' and trial_ends_at <= app_now()) order by gym_id`);
  let issued = 0, failed = 0;
  for (const { gymId } of gyms) {
    try {
      // One transaction per gym, so a problem in one never holds up the rest
      const r = await withSystem((tx) => advance(tx, gymId));
      issued += r.issued;
      await deliver(r.mails);
    } catch (e) {
      failed++;
      logError(`[billing ${gymId}]`, e);
    }
  }
  if (failed) throw new Error(`Billing failed for ${failed} of ${gyms.length} gyms. ${issued} invoices were made. See the server log.`);
  return { gyms: gyms.length, issued };
}
