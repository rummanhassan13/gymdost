/**
 * Runs before "next build" when the live site is built where the database can be reached: on Hostinger ("npm run build:hostinger"
 * sets LIVE_SITE=1) and in Vercel's production builds. Anywhere else it does nothing.
 * It brings the database up to date, and does the optional steps that are switched on in the settings (see .env.example).
 * Build logs can be read by others, so it never prints a password, a link or a setting.
 */
import { createHash } from "node:crypto";
import postgres from "postgres";
import { migrate, setupUrl } from "./migrate";

const OWNER = "owner@example.com", DESK = "desk@example.com"; // example.com belongs to nobody, so no mail can reach a stranger
const open = (url: string) => postgres(url, { max: 1, prepare: false, onnotice: () => {} });

/** Supabase's own scheduler calls the clock every 5 minutes. The secret stays in Supabase's vault, not in the schedule. */
export async function clockInDatabase(url: string, appUrl: string, secret: string) {
  if (!/^https:\/\/[a-z0-9.-]+$/.test(appUrl)) throw new Error("APP_URL has to be an https address without a slash at the end");
  const sql = open(url);
  try {
    await sql`create extension if not exists pg_cron`;
    await sql`create extension if not exists pg_net`;
    await sql.begin(async (tx) => {
      const [old] = await tx`select id from vault.secrets where name = 'gymdost_clock'`;
      if (old) await tx`select vault.update_secret(${old.id}::uuid, ${secret})`;
      else await tx`select vault.create_secret(${secret}, 'gymdost_clock')`;
      const call = `select net.http_post(url := '${appUrl}/api/jobs/tick', headers := jsonb_build_object('x-gateway-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'gymdost_clock')), timeout_milliseconds := 60000)`;
      await tx`select cron.schedule('gymdost-clock', '*/5 * * * *', ${call})`;
      await tx`select cron.schedule('gymdost-clock-tidy', '17 22 * * *', ${"delete from cron.job_run_details where end_time < now() - interval '3 days'"})`;
    });
  } finally { await sql.end(); }
}

/** Links, valid for 7 days from the first time they are set, where the demo's owner and front desk choose their passwords. */
export async function demoLinks(url: string, tokens: string[]) {
  const sql = open(url);
  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true)`;
      for (const [i, email] of [OWNER, DESK].entries()) {
        const [u] = await tx`select u.id from users u join staff s on s.user_id = u.id join gyms g on g.id = s.gym_id where u.email = ${email} and g.slug = 'iron-republic-demo' and not u.is_platform_admin`;
        if (!u) throw new Error("The demo gym has no such person. Set DEMO_FRESH=1 to make it again.");
        await tx`insert into auth_tokens (user_id, kind, token_hash, expires_at) values (${u.id}, 'reset', ${createHash("sha256").update(tokens[i]).digest("hex")}, now() + interval '7 days') on conflict (token_hash) do nothing`;
      }
    });
  } finally { await sql.end(); }
}

export function readTokens(v: string) {
  const t = v.split(",").map((x) => x.trim());
  if (t.length !== 2 || t[0] === t[1] || t.some((x) => !/^[\w-]{24,80}$/.test(x))) throw new Error("DEMO_LINKS needs two different random texts of 24 or more letters and digits, with a comma between");
  return t;
}

/** Everything the live site can't do without. Without the storage settings receipt pictures would sit in the app's own folder, which the next update replaces. */
const NEEDED = ["DATABASE_URL", "APP_URL", "APP_SECRET", "GATEWAY_SECRET", "R2_ACCOUNT_ID", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"];
export function missingSettings(e: Record<string, string | undefined>) {
  const elsewhere = !!e.R2_ENDPOINT?.trim(); // storage at another company has an address of its own, not a Cloudflare account
  return NEEDED.filter((k) => !e[k]?.trim() && !(elsewhere && k === "R2_ACCOUNT_ID"));
}

export async function onDeploy(log: (s: string) => void = console.log) {
  const e = process.env;
  if (e.LIVE_SITE === "1") {
    const missing = missingSettings(e);
    if (missing.length) throw new Error(`These settings are missing: ${missing.join(", ")}. docs/HOSTINGER.md says what goes in each.`);
    if (!/^https:\/\/[a-z0-9.-]+$/.test(e.APP_URL!)) throw new Error("APP_URL has to look like https://nafaro.app, with nothing after the name");
  } else if (e.VERCEL_ENV !== "production" || !e.DATABASE_URL) return log("Not the live site, or no database yet: nothing to set up.");
  const url = setupUrl(e)!;
  const tokens = e.DEMO_LINKS ? readTokens(e.DEMO_LINKS) : null;
  await migrate(url, log);
  log("The database is up to date.");
  if (e.CLOCK_IN_DATABASE === "1") {
    if (!e.APP_URL || !e.GATEWAY_SECRET) throw new Error("CLOCK_IN_DATABASE needs APP_URL and GATEWAY_SECRET");
    try {
      await clockInDatabase(url, e.APP_URL, e.GATEWAY_SECRET);
      log("Supabase runs the clock every 5 minutes.");
    } catch (err) {
      if (e.LIVE_SITE !== "1") throw err;
      // The site works without it, only reminders and summaries wait. Better online with a warning than not online.
      log(`THE CLOCK IS NOT RUNNING: ${(err as Error).message}. Reminders and summaries wait until it does: docs/HOSTINGER.md, "The clock".`);
    }
  }
  if (tokens) {
    const sql = open(url);
    const [there] = await sql`select 1 from gymdost.gyms where slug = 'iron-republic-demo'`.finally(() => sql.end());
    if (!there || e.DEMO_FRESH === "1") {
      log("Making the demo gym. From a build far from the database this can take 20 minutes or more.");
      const { makeDemoGym } = await import("./demo-gym");
      const r = await makeDemoGym({ email: OWNER, deskEmail: DESK, fresh: !!there });
      log(`Made the demo gym: ${r.members} members, ${r.payments} payments, ${r.checkins} check-ins.`);
    }
    await demoLinks(url, tokens);
    log("The demo gym is ready.");
  }
  if (e.CHECK_LIVE === "1") {
    if (!e.APP_URL) throw new Error("CHECK_LIVE needs APP_URL");
    const { checkLive } = await import("./check-live");
    await checkLive(url, e.APP_URL, log);
  }
}

if (process.argv[1]?.endsWith("on-deploy.ts")) onDeploy().then(() => process.exit(0), (err) => { console.error(err.message); process.exit(1); });
