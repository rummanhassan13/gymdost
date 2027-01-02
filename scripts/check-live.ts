/**
 * Checks the running site from outside, the way a browser would use it: the demo gym's owner and front desk, one made-up
 * payment, a receipt picture there and back, and a second gym that must not see any of it.
 * It opens its own short sessions in the database, so it needs nobody's password, and removes them and the second gym at the end.
 * The made-up payment stays in the demo gym.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { deleteGym } from "./delete-gym";

const DEMO = "iron-republic-demo";

export async function checkLive(url: string, appUrl: string, log: (s: string) => void = console.log) {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  const made: string[] = [], other = `live-check-${randomBytes(5).toString("hex")}`;
  const fail = (s: string): never => { throw new Error(`Live check failed: ${s}`); };
  const cookie = appUrl.startsWith("https://") ? "__Host-gd_session" : "gd_session";
  const session = async (userId: string, gymId: string) => {
    const token = randomBytes(32).toString("base64url"), hash = createHash("sha256").update(token).digest("hex");
    await sql`insert into gymdost.sessions (token_hash, user_id, gym_id, expires_at) values (${hash}, ${userId}, ${gymId}, now() + interval '10 minutes')`;
    made.push(hash);
    return async (method: string, path: string, body?: unknown) => {
      const form = body instanceof FormData;
      const r = await fetch(appUrl + path, { method, redirect: "manual", signal: AbortSignal.timeout(60_000), headers: { cookie: `${cookie}=${token}`, ...(body && !form ? { "content-type": "application/json" } : {}) }, body: form ? body : body ? JSON.stringify(body) : undefined });
      return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()), json() { return JSON.parse(this.bytes.toString("utf8")); } };
    };
  };
  const ok = (r: { status: number; bytes: Buffer }, what: string) => { if (r.status !== 200) fail(`${what} answered ${r.status}`); };
  try {
    ok(await fetch(`${appUrl}/api/health`).then(async (r) => ({ status: r.status, bytes: Buffer.from(await r.arrayBuffer()) })), "the health page");
    const people = await sql`select s.role, s.user_id, s.gym_id from gymdost.staff s join gymdost.gyms g on g.id = s.gym_id where g.slug = ${DEMO} and s.role in ('owner','receptionist') and s.active order by s.role, s.user_id = (select id from gymdost.users where email = 'desk@example.com') desc`;
    const as = (role: string) => people.find((p) => p.role === role) ?? fail(`the demo gym has no ${role}`);
    const gymId = as("owner").gym_id as string;
    const owner = await session(as("owner").user_id, gymId), desk = await session(as("receptionist").user_id, gymId);

    const dash = await owner("GET", "/api/dashboard"); ok(dash, "the owner's Today page");
    if (typeof dash.json().money?.collected !== "number") fail("the owner sees no totals");
    const deskDash = await desk("GET", "/api/dashboard"); ok(deskDash, "the front desk's Today page");
    if (deskDash.json().money?.collected !== undefined) fail("the front desk sees the owner's totals");
    if ((await desk("GET", "/api/billing")).status !== 403) fail("the front desk can open Billing");
    log("Owner and front desk each see their own Today page.");

    const list = await desk("GET", "/api/members"); ok(list, "the member list");
    const member = list.json().find((m: any) => m.status === "overdue") ?? list.json().find((m: any) => m.status === "active");
    const paid = await desk("POST", "/api/payments", { memberId: member.id, amount: member.price, method: "cash", idempotencyKey: randomUUID() }); ok(paid, "taking a payment");
    const after = await owner("GET", "/api/dashboard");
    if (after.json().money.collected !== dash.json().money.collected + member.price) fail("the owner's total didn't go up by the payment");
    log(`The front desk took a made-up payment of PKR ${member.price}, and the owner's total went up by it.`);

    const [hidden] = await sql`select f.id from gymdost.files f where f.gym_id = ${gymId} limit 1`;
    if (hidden) {
      const pic = await owner("GET", `/api/files/${hidden.id}`); ok(pic, "a receipt picture");
      if (pic.bytes.subarray(1, 4).toString() !== "PNG") fail("the receipt picture came back damaged");
      log("A stored receipt picture opens.");
    }

    const second = await sql.begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true)`;
      const [u] = await tx`insert into users (name, email) values ('Live Check', ${`${other}@example.com`}) returning id`;
      const [g] = await tx`insert into gyms (slug, name, approval) values (${other}, 'Live check', 'open') returning id`;
      await tx`insert into staff (gym_id, user_id, role, name, joined_at) values (${g.id}, ${u.id}, 'owner', 'Live Check', now())`;
      await tx`insert into plans (gym_id, name, price, months, sort) values (${g.id}, 'Monthly', 5000, 1, 0)`;
      await tx`insert into subscriptions (gym_id, trial_ends_at) values (${g.id}, now() + interval '1 day')`;
      return { user: u.id as string, gym: g.id as string };
    });
    const stranger = await session(second.user, second.gym);
    const theirs = await stranger("GET", "/api/members"); ok(theirs, "the second gym's member list");
    if (theirs.json().length) fail("a second gym sees members that aren't its own");
    for (const path of [`/api/members/${member.id}`, ...(hidden ? [`/api/files/${hidden.id}`] : [])]) if ((await stranger("GET", path)).status !== 404) fail("a second gym can open the demo gym's records");
    if ((await stranger("POST", "/api/payments", { memberId: member.id, amount: 1, method: "cash" })).status !== 404) fail("a second gym can take payments for the demo gym's members");
    const foreign = await session(second.user, gymId); // a session that claims the demo gym without working there
    const got = await foreign("GET", "/api/members");
    if (got.status === 200 && got.json().length) fail("someone who doesn't work in the demo gym can read its members");
    log("A second gym can't see or change anything of the demo gym.");

    const [clock] = await sql`select extract(epoch from now() - max(started_at))::int as ago from gymdost.job_runs`;
    log(clock?.ago == null ? "The clock hasn't run yet." : `The clock last ran ${Math.round(clock.ago / 60)} minutes ago.`);
    log("Live check passed.");
  } finally {
    if (made.length) await sql`delete from gymdost.sessions where token_hash in ${sql(made)}`;
    const [left] = await sql`select 1 from gymdost.gyms where slug = ${other}`;
    await sql.end();
    if (left) await deleteGym(url, other, other);
  }
}
