import "server-only";
import { now } from "../clock";
import { pool, withSystem } from "../db";
import { logError } from "../errors";
import * as billing from "./billing";
import * as cleanup from "./cleanup";
import * as inbox from "./inbox";
import * as reminders from "./reminders";
import * as summary from "./summary";

/** Work that happens by itself. Every job is safe to run twice and picks up whatever an earlier run missed. */
const JOBS: { name: string; everyMinutes: number; run: () => Promise<Record<string, unknown>> }[] = [
  { name: "inbox", everyMinutes: 1, run: inbox.run },
  { name: "reminders", everyMinutes: 15, run: reminders.run },
  { name: "summary", everyMinutes: 15, run: summary.run },
  { name: "billing", everyMinutes: 60, run: billing.run },
  { name: "cleanup", everyMinutes: 1440, run: cleanup.run },
];

/** Runs what is due. Called every few minutes by the Cloudflare gateway (or any other clock). `only` forces one job. */
export async function tick(only?: string) {
  const out: Record<string, unknown> = {};
  for (const j of JOBS) {
    if (only && j.name !== only) continue;
    const id = await withSystem(async (tx) => {
      // One runner at a time per job; the lock ends with this short transaction, the row marks the run.
      await tx`select pg_advisory_xact_lock(hashtext(${"job:" + j.name}))`;
      const [last] = await tx`select started_at, finished_at from job_runs where job = ${j.name} order by started_at desc limit 1`;
      const age = last ? (now().getTime() - Date.parse(last.startedAt)) / 60_000 : Infinity;
      if (!only && age >= 0 && age < j.everyMinutes - 0.5) return null;
      if (last && !last.finishedAt && age >= 0 && age < 10) return null; // still running
      const [r] = await tx`insert into job_runs (job, started_at) values (${j.name}, app_now()) returning id`;
      return r.id as number;
    });
    if (id === null) { out[j.name] = "not due"; continue; }
    let ok = true, detail: Record<string, unknown>;
    try { detail = await j.run(); } catch (e) {
      ok = false; detail = { error: String((e as Error).message).slice(0, 500) };
      logError(`[job ${j.name}]`, e);
    }
    await withSystem((tx) => tx`update job_runs set finished_at = app_now(), ok = ${ok}, detail = ${pool().json(detail as any)} where id = ${id}`);
    out[j.name] = ok ? detail : { failed: detail.error };
  }
  return out;
}
