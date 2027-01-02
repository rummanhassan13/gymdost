import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAdmin } from "../scripts/make-admin";
import { totpAt } from "../src/server/crypto";
import { BASE, Client, newGym, newPhone, PASSWORD, setClock, sql, type TestGym } from "./helpers/client";

const DB = () => process.env.DATABASE_URL!;
const adminEmail = `admin${Date.now()}@example.com`;
let admin: Client, a: TestGym, b: TestGym;
const tick = (job = "billing") => fetch(`${BASE()}/api/jobs/tick?job=${job}`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } }).then((r) => r.json());
const audits = (g: TestGym) => sql()`select actor, action, detail from gymdost.audit where gym_id = ${g.gymId} order by id`;
const logged = () => sql()`select action, detail, gym_id from gymdost.admin_log order by id`;
const [GET, POST] = ["GET", "POST"] as const;

beforeAll(async () => {
  // Totals here cover every gym, so put away what other test files left behind.
  await sql()`delete from gymdost.job_runs`; await sql()`delete from gymdost.leads`; await sql()`delete from gymdost.billing_events`;
  await sql()`update gymdost.invoices set status = 'void'`;
  await sql()`update gymdost.subscriptions set status = 'cancelled'`;
  a = await newGym("Alpha Fitness"); b = await newGym("Beta Fitness");
  const r = await makeAdmin(DB(), { who: adminEmail, name: "Platform Person", appUrl: BASE() });
  admin = new Client("admin");
  await admin.ok(POST, "/api/auth/link", { token: r.link!.split("/link/")[1], password: PASSWORD });
});
beforeEach(() => sql()`delete from gymdost.rate_limits`);
afterAll(() => setClock(null));

describe("who gets in", () => {
  it("there is no admin until someone makes one, and the script says what to do", async () => {
    await expect(makeAdmin(DB(), { who: "nobody@example.com", appUrl: BASE() })).rejects.toThrow(/--name/);
    await expect(makeAdmin(DB(), { who: "not a contact", name: "X" })).rejects.toThrow(/mobile number/);
    const out = execFileSync("npx", ["tsx", "scripts/make-admin.ts", a.phone, "--existing"], { env: { ...process.env, MIGRATION_DATABASE_URL: "" } }).toString();
    expect(out).toContain("usual password");
    expect(out).not.toContain(PASSWORD);
    execFileSync("npx", ["tsx", "scripts/make-admin.ts", a.phone, "--remove"], { env: process.env });
    expect((await a.owner.get("/api/admin/overview")).status).toBe(404);
  });
  it("asks for 2-step login before anything opens", async () => {
    expect((await admin.get("/api/admin/overview")).error?.code).toBe("mfa_required");
    const { secret } = await admin.ok(POST, "/api/account/totp", { password: PASSWORD });
    await admin.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    expect((await admin.get("/api/admin/overview")).status).toBe(200);
  });
  it("is hidden from everyone else, on every route", async () => {
    const id = a.gymId;
    const routes: ["GET" | "POST" | "PATCH" | "DELETE", string][] = [
      [GET, "/api/admin/overview"], [GET, "/api/admin/gyms"], [GET, `/api/admin/gyms/${id}`], [POST, `/api/admin/gyms/${id}/action`], [POST, `/api/admin/gyms/${id}/visit`], [POST, `/api/admin/gyms/${id}/reset-link`],
      ["DELETE", "/api/admin/visit"], [GET, "/api/admin/signups"], [POST, `/api/admin/signups/${id}`], [GET, "/api/admin/usage"], [GET, "/api/admin/invoices"], [POST, `/api/admin/invoices/${id}`], [POST, "/api/admin/payment-problems"], [GET, "/api/admin/leads"], ["PATCH", `/api/admin/leads/${id}`], [GET, "/api/admin/log"],
    ];
    for (const [m, p] of routes) {
      expect((await a.owner.call(m, p, m === "GET" ? undefined : {})).status, `owner ${m} ${p}`).toBe(404);
      expect((await new Client().call(m, p, m === "GET" ? undefined : {})).status, `visitor ${m} ${p}`).toBe(401);
    }
  });
});

describe("pages", () => {
  it("open for the right people only", async () => {
    for (const p of ["/admin", "/admin/invoices", "/admin/leads", "/admin/health", "/admin/signups", "/admin/usage", `/admin/gyms/${a.gymId}`]) {
      const mine = await admin.raw("GET", p);
      expect(mine.status, p).toBe(200); expect(await mine.text(), p).toContain("Jobs and record");
      const theirs = await (await a.owner.raw("GET", p)).text(); // streamed, so what matters is what it holds
      expect(theirs, p).not.toContain("Jobs and record");
      expect((await new Client().raw("GET", p)).headers.get("location"), p).toBe("/login?next=/admin");
    }
    for (const p of ["/app/billing", "/app/billing/test-payment", "/app/settings", "/app/account"]) expect((await a.owner.raw("GET", p)).status, p).toBe(200);
  });
});

describe("gyms", () => {
  it("finds gyms by name, owner's phone and status", async () => {
    const find = async (q: string) => (await admin.ok(GET, `/api/admin/gyms?${q}`)).map((g: any) => g.name);
    expect(await find("q=alpha")).toEqual(["Alpha Fitness"]);
    expect(await find(`q=${encodeURIComponent(b.phone)}`)).toEqual(["Beta Fitness"]);
    expect(await find("q=100%25")).toEqual([]); // a % is a character here, not "anything"
    expect(await find("status=suspended")).toEqual([]);
    expect((await find("status=trialing")).length).toBeGreaterThanOrEqual(2);
  });
  it("extends a trial, also after it ended, but not once a gym has paid", async () => {
    await sql()`update gymdost.subscriptions set trial_ends_at = now() - interval '2 days' where gym_id = ${a.gymId}`;
    await tick();
    await admin.ok(POST, `/api/admin/gyms/${a.gymId}/action`, { action: "extend_trial", days: 7, reason: "Asked for more time" });
    let d = await admin.ok(GET, `/api/admin/gyms/${a.gymId}`);
    expect(d.status).toBe("trialing");
    expect(Math.round((Date.parse(d.trialEndsAt) - Date.now()) / 86_400_000)).toBe(7);
    expect(d.invoices.map((i: any) => i.status)).toEqual(["void"]);
    await sql()`update gymdost.subscriptions set trial_ends_at = now() - interval '1 day' where gym_id = ${a.gymId}`;
    await tick();
    d = await admin.ok(GET, `/api/admin/gyms/${a.gymId}`);
    await admin.ok(POST, `/api/admin/invoices/${d.invoices[0].id}`, { action: "paid", ref: "MANUAL-0001", note: "Seen in the bank app" });
    expect((await admin.post(`/api/admin/gyms/${a.gymId}/action`, { action: "extend_trial", days: 7 })).error?.code).toBe("paying");
    const o = await admin.ok(GET, "/api/admin/overview");
    expect(o.paying).toBe(1);
    expect(o.mrr).toBe(4500);
  });
  it("pauses and reopens a gym with a reason, without charging for the pause", async () => {
    expect((await admin.post(`/api/admin/gyms/${b.gymId}/action`, { action: "pause", reason: "" })).status).toBe(422);
    await admin.ok(POST, `/api/admin/gyms/${b.gymId}/action`, { action: "pause", reason: "Reported as fake" });
    expect((await b.owner.patch("/api/gym", { area: "x" })).status).toBe(402);
    expect((await b.owner.ok(GET, "/api/me")).locked).toContain("paused");
    expect((await b.owner.ok(GET, "/api/billing")).pausedReason).toBe("Reported as fake");
    expect((await b.owner.post("/api/billing/restart")).status).toBe(403); // the owner can't undo it
    await sql()`update gymdost.subscriptions set trial_ends_at = now() - interval '40 days' where gym_id = ${b.gymId}`;
    await tick();
    expect((await admin.ok(GET, `/api/admin/gyms/${b.gymId}`)).invoices).toHaveLength(0);
    await admin.ok(POST, `/api/admin/gyms/${b.gymId}/action`, { action: "reopen", reason: "It was a mistake" });
    await tick();
    const d = await admin.ok(GET, `/api/admin/gyms/${b.gymId}`);
    expect(d.invoices).toHaveLength(1); // one from today, not one for each paused month
    expect((await b.owner.patch("/api/gym", { area: "x" })).status).toBe(200);
  });
});

describe("invoices waiting", () => {
  it("are marked paid or sent back, and a sent back transfer gives a few more days", async () => {
    const [i] = (await b.owner.ok(GET, "/api/billing")).invoices;
    await b.owner.ok(POST, `/api/billing/invoices/${i.id}/submit`, { ref: "TYPO-55501", method: "raast" });
    const w = await admin.ok(GET, "/api/admin/invoices?status=submitted");
    expect(w.invoices).toMatchObject([{ gym: "Beta Fitness", ref: "TYPO-55501", amount: 4500 }]);
    await admin.ok(POST, `/api/admin/invoices/${i.id}`, { action: "send_back", reason: "No transfer with this ID" });
    let [j] = (await b.owner.ok(GET, "/api/billing")).invoices;
    expect(j).toMatchObject({ status: "open", sentBackReason: "No transfer with this ID", ref: null });
    await b.owner.ok(POST, `/api/billing/invoices/${i.id}/submit`, { ref: "RIGHT-55502", method: "raast" });
    const both = await Promise.all([1, 2].map(() => admin.post(`/api/admin/invoices/${i.id}`, { action: "paid" })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    [j] = (await b.owner.ok(GET, "/api/billing")).invoices;
    expect(j).toMatchObject({ status: "paid", ref: "RIGHT-55502" });
    // that ID is used up for every gym
    await sql()`update gymdost.subscriptions set current_period_end = current_date where gym_id = ${a.gymId}`;
    await sql()`update gymdost.invoices set period_start = period_start - 31, period_end = period_end - 31 where gym_id = ${a.gymId} and status = 'paid'`;
    await tick();
    const open = (await a.owner.ok(GET, "/api/billing")).invoices.find((x: any) => x.status === "open");
    expect((await a.owner.post(`/api/billing/invoices/${open.id}/submit`, { ref: "right 55502", method: "bank" })).error?.code).toBe("duplicate_ref");
  });
});

describe("support visits", () => {
  it("need a reason, last an hour, can only look, and the owner sees them", async () => {
    expect((await admin.post(`/api/admin/gyms/${a.gymId}/visit`, { reason: "hi" })).status).toBe(422);
    expect((await admin.get("/api/staff")).status).toBe(403); // not in any gym yet
    await admin.ok(POST, `/api/admin/gyms/${a.gymId}/visit`, { reason: "Owner asked why a member is blocked" });
    expect((await admin.ok(GET, "/api/me")).role).toBe("support");
    expect((await admin.get("/api/staff")).status).toBe(200);
    for (const [m, p] of [["PATCH", "/api/gym"], ["POST", "/api/staff"], ["POST", "/api/billing/cancel"]] as const) expect((await admin.call(m, p, { name: "x" })).status, p).toBe(403);
    const [v] = await a.owner.ok(GET, "/api/support-visits");
    expect(v).toMatchObject({ adminName: "Platform Person", reason: "Owner asked why a member is blocked", endedAt: null });
    expect(Date.parse(v.expiresAt) - Date.parse(v.startedAt)).toBe(3_600_000);
    expect((await audits(a)).at(-1)).toMatchObject({ actor: "Platform Person (Nafaro)", action: "Started a support visit" });
    expect((await (await a.staff("manager")).get("/api/support-visits")).status).toBe(403);
    expect((await b.owner.post(`/api/support-visits/${v.id}/end`)).status).toBe(409); // another gym's owner
  });
  it("end when the hour is up, when the admin leaves, or when the owner says so", async () => {
    await sql()`update gymdost.support_access set started_at = now() - interval '61 minutes', expires_at = now() - interval '1 minute' where gym_id = ${a.gymId}`;
    expect((await admin.get("/api/staff")).status).toBe(403);
    await admin.ok(POST, `/api/admin/gyms/${a.gymId}/visit`, { reason: "Second look" });
    await admin.ok("DELETE", "/api/admin/visit");
    expect((await admin.get("/api/staff")).status).toBe(403);
    await admin.ok(POST, `/api/admin/gyms/${a.gymId}/visit`, { reason: "Third look" });
    await a.owner.ok(POST, `/api/support-visits/${(await a.owner.ok(GET, "/api/support-visits"))[0].id}/end`);
    expect((await admin.get("/api/staff")).status).toBe(403);
  });
});

describe("an owner who can't get in", () => {
  it("gets a one-hour link, only owners, only with a reason, and it is recorded without the link", async () => {
    const d = await admin.ok(GET, `/api/admin/gyms/${b.gymId}`);
    const owner = d.staff.find((s: any) => s.role === "owner");
    const manager = await b.staff("manager");
    const m = (await admin.ok(GET, `/api/admin/gyms/${b.gymId}`)).staff.find((s: any) => s.role === "manager");
    expect((await admin.post(`/api/admin/gyms/${b.gymId}/reset-link`, { staffId: owner.id, reason: "" })).status).toBe(422);
    expect((await admin.post(`/api/admin/gyms/${b.gymId}/reset-link`, { staffId: m.id, reason: "Not an owner" })).error?.code).toBe("not_owner");
    expect((await admin.post(`/api/admin/gyms/${a.gymId}/reset-link`, { staffId: owner.id, reason: "Wrong gym" })).status).toBe(404);
    const { url } = await admin.ok(POST, `/api/admin/gyms/${b.gymId}/reset-link`, { staffId: owner.id, reason: "Called back on the number we have" });
    const token = url.split("/link/")[1];
    await new Client().ok(POST, "/api/auth/link", { token, password: "another horse 43" });
    expect((await b.owner.get("/api/me")).status).toBe(401); // signed out everywhere
    await b.owner.ok(POST, "/api/auth/login", { identifier: b.phone, password: "another horse 43" });
    const text = JSON.stringify([await audits(b), await logged()]);
    expect(text).toContain("Called back on the number we have");
    expect(text).not.toContain(token);
    void manager;
  });
});

describe("leads", () => {
  const lead = (over: object = {}) => ({ name: "Curious Owner", gym: "Curious Gym", phone: newPhone(), city: "Model Town, Lahore", note: "", website: "", ...over });
  it("are saved once, bots are ignored, and bad numbers are refused", async () => {
    const v = new Client(), l = lead();
    await Promise.all([v.ok(POST, "/api/leads", l), v.ok(POST, "/api/leads", { ...l, note: "Call after 5" })]);
    await v.ok(POST, "/api/leads", lead({ name: "Bot", website: "http://spam.example" }));
    expect((await v.post("/api/leads", lead({ phone: "12345" }))).error?.code).toBe("bad_phone");
    expect((await v.post("/api/leads", lead({ name: "" }))).status).toBe(422);
    const list = await admin.ok(GET, "/api/admin/leads");
    expect(list.map((x: any) => x.name)).toEqual(["Curious Owner"]);
    await admin.ok("PATCH", `/api/admin/leads/${list[0].id}`, { status: "contacted" });
    expect((await admin.ok(GET, "/api/admin/leads"))[0].status).toBe("contacted");
    expect((await admin.patch(`/api/admin/leads/${list[0].id}`, { status: "maybe" })).status).toBe(422);
  });
  it("stop after ten an hour from one place", async () => {
    let last = 0;
    for (let i = 0; i < 11; i++) last = (await new Client().post("/api/leads", lead())).status;
    expect(last).toBe(429);
  });
});

describe("the clock", () => {
  it("raises a flag when nothing has run for 30 minutes, and when a job fails", async () => {
    await tick();
    let h = (await admin.ok(GET, "/api/admin/overview")).health;
    expect(h.clockStopped).toBe(false);
    await sql()`update gymdost.job_runs set started_at = started_at - interval '31 minutes'`;
    await sql()`update gymdost.job_runs set ok = false, detail = '{"error":"boom"}' where id = (select max(id) from gymdost.job_runs where job = 'billing')`;
    h = (await admin.ok(GET, "/api/admin/overview")).health;
    expect(h.clockStopped).toBe(true);
    expect(h.jobs.find((j: any) => j.job === "billing")).toMatchObject({ ok: false, error: "boom", failures24: 1 });
    expect(h.jobs.find((j: any) => j.job === "reminders").startedAt).toBeNull();
  });
});

describe("the record", () => {
  it("has every admin action and can't be changed", async () => {
    const actions = new Set((await logged()).map((l) => l.action));
    for (const x of ["Added an admin", "Removed an admin", "Extended free trial", "Paused gym", "Opened gym again", "Marked invoice paid", "Sent invoice back", "Started a support visit", "Ended a support visit", "Made a password link for an owner", "Changed a lead"]) expect(actions, x).toContain(x);
    await expect(sql()`delete from gymdost.admin_log`).rejects.toThrow(/append-only/);
    await expect(sql()`update gymdost.admin_log set detail = ''`).rejects.toThrow(/append-only/);
  });
});
