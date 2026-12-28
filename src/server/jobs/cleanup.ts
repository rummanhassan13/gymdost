import "server-only";
import { withSystem } from "../db";

/** Clears out expired sign-ins, used links and old counters. */
export async function run() {
  return withSystem(async (tx) => ({
    sessions: (await tx`delete from sessions where expires_at < now() or last_seen_at < now() - case when is_app then interval '61 days' else interval '30 days' end`).count,
    links: (await tx`delete from auth_tokens where expires_at < now() - interval '7 days'`).count,
    limits: (await tx`delete from rate_limits where resets_at < now()`).count,
    commands: (await tx`delete from device_commands where status in ('done','failed','dropped') and created_at < now() - interval '30 days'`).count,
    runs: (await tx`delete from job_runs where started_at < now() - interval '14 days'`).count,
  }));
}
