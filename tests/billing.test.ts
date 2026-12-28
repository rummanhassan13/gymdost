import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { monthlyBill, priceFor, PRICING } from "../src/lib/pricing";
import { signTestWebhook, testMoneyAllowed } from "../src/server/billing/provider";
import { BASE, newGym, setClock, sql, type TestGym } from "./helpers/client";

const tick = async () => {
  const r = await fetch(`${BASE()}/api/jobs/tick?job=billing`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } });
  const j = await r.json();
  expect(j.billing?.failed).toBeUndefined();
  return j.billing;
};
/** Noon in Karachi on that day. */
const at = (day: string, time = "12:00:00") => setClock(`${day}T${time}+05:00`);
const sub = async (g: TestGym) => (await sql()`select plan, next_plan, status, trial_ends_at, current_period_start::text as start, current_period_end::text as end, anchor_day, cancel_at_period_end from gymdost.subscriptions where gym_id = ${g.gymId}`)[0];
const invoices = (g: TestGym) => sql()`select id, number, plan, status, amount, active_members, period_start::text as start, period_end::text as end, due_date::text as due, note from gymdost.invoices where gym_id = ${g.gymId} order by period_start, issued_at`;
const trialEnds = (g: TestGym, iso: string) => sql()`update gymdost.subscriptions set trial_ends_at = ${iso}::timestamptz where gym_id = ${g.gymId}`;
let code = 5000;
async function members(g: TestGym, n: number, due: string, extra: Record<string, unknown> = {}) {
  const rows = Array.from({ length: n }, () => ({ gym_id: g.gymId, code: ++code, name: `M ${code}`, plan_id: g.planId, join_date: "2026-01-01", due_date: due, anchor_day: Number(due.slice(8)), ...extra }));
  await sql().begin(async (tx) => { await tx`set local search_path = gymdost, pg_temp`; await tx`insert into members ${tx(rows)}`; });
}
const pay = (invoiceId: string) => { // what the pretend payment company sends
  const body = JSON.stringify({ eventId: `evt_${invoiceId}`, kind: "paid", invoiceId, amount: 4500, currency: "PKR", paymentRef: `ref_${invoiceId}` });
  return body;
};
const sendWebhook = async (body: string, when: string, sig?: string) => {
  const t = Math.floor(Date.parse(when) / 1000);
  return fetch(`${BASE()}/api/billing/webhook/test`, { method: "POST", body, headers: { "x-test-timestamp": String(t), "x-test-signature": sig ?? signTestWebhook(body, t) } });
};

afterAll(() => setClock(null));
beforeEach(async () => { await sql()`delete from gymdost.rate_limits`; await setClock(null); });

describe("prices", () => {
  it("come from one place", () => {
    expect([0, 150, 151, 300, 301, 1000, 1500].map((n) => priceFor(n))).toEqual([4500, 4500, 8500, 8500, 13500, 13500, 13500]);
    expect([80, 220, 600].map((n) => priceFor(n, true))).toEqual([6500, 8500, 13500]);
    expect(monthlyBill(80, true)).toEqual({ plan: "starter", amount: 6500, doorFee: PRICING.starterDoor });
  });
});

describe("invoices", () => {
  it("does nothing during the trial, then counts only members who are active on that day", async () => {
    const g = await newGym("Counting Gym");
    await trialEnds(g, "2027-01-31T10:00:00+05:00");
    await members(g, 149, "2027-02-10"); // paid up
    await members(g, 1, "2027-01-02"); // 29 days late: still a member
    await members(g, 1, "2027-01-01"); // 30 days late: still a member
    await members(g, 1, "2026-12-31"); // 31 days late: lapsed
    await members(g, 1, "2027-02-10", { frozen_from: "2027-01-20", frozen_until: "2027-02-05" });
    await members(g, 1, "2027-02-10", { archived_at: "2027-01-10T00:00:00Z" });
    await at("2027-01-31", "09:59:00"); await tick();
    expect(await invoices(g)).toHaveLength(0);
    await at("2027-01-31", "10:01:00"); await tick(); await tick();
    const [i, ...more] = await invoices(g);
    expect(more).toHaveLength(0);
    expect(i).toMatchObject({ status: "open", plan: "standard", active_members: 151, amount: 8500, start: "2027-01-31", end: "2027-02-28", due: "2027-02-07" });
    expect(await sub(g)).toMatchObject({ status: "active", anchor_day: 31 });
  });
  it("uses the gym's own calendar day, not UTC", async () => {
    const g = await newGym("Night Gym");
    await trialEnds(g, "2027-03-05T02:00:00+05:00"); // still 4 March in UTC
    await at("2027-03-05", "02:30:00"); await tick();
    expect((await invoices(g))[0]).toMatchObject({ start: "2027-03-05", due: "2027-03-12" });
  });
  it("keeps the 31st at month ends and makes one invoice a month", async () => {
    const g = await newGym("Month End Gym");
    await trialEnds(g, "2027-01-31T10:00:00+05:00");
    for (const day of ["2027-01-31", "2027-02-27", "2027-02-28", "2027-03-30", "2027-03-31", "2027-04-30"]) {
      await at(day); await tick();
      await sql()`update gymdost.invoices set status = 'paid' where gym_id = ${g.gymId} and status = 'open'`;
    }
    expect((await invoices(g)).map((i) => i.start)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    expect((await sub(g)).end).toBe("2027-05-31");
  });
  it("catches up after missed runs, giving a full week to pay, and doesn't double up when two clocks run together", async () => {
    const g = await newGym("Missed Gym");
    await trialEnds(g, "2027-01-10T10:00:00+05:00");
    await at("2027-03-12");
    // Two runners at the same moment, straight at the service's own route
    await Promise.all([tick(), tick(), tick()]);
    await tick();
    const list = await invoices(g);
    expect(list.map((i) => i.start)).toEqual(["2027-01-10", "2027-02-10", "2027-03-10"]);
    expect(new Set(list.map((i) => i.due))).toEqual(new Set(["2027-03-19"]));
    expect((await sub(g)).status).toBe("active");
  });
  it("makes one invoice even when two servers bill the same gym at the same instant", async () => {
    const g = await newGym("Racing Gym");
    await trialEnds(g, "2026-12-01T10:00:00+05:00");
    const { advance } = await import("../src/server/services/billing");
    const { withSystem } = await import("../src/server/db");
    const runs = await Promise.all([1, 2, 3, 4].map(() => withSystem((tx) => advance(tx, g.gymId))));
    expect(runs.reduce((n, r) => n + r.issued, 0)).toBe((await invoices(g)).length);
    expect(new Set((await invoices(g)).map((i) => i.start)).size).toBe((await invoices(g)).length);
  });
  it("puts each month on the plan that fits the gym's size, up and down, and says so", async () => {
    const g = await newGym("Growing Gym");
    await members(g, 150, "2027-06-20");
    await trialEnds(g, "2027-06-10T10:00:00+05:00");
    await at("2027-06-09");
    expect((await g.owner.ok("GET", "/api/billing")).estimate).toEqual({ plan: "starter", amount: 4500, doorFee: 0, on: "2027-06-10" });
    await at("2027-06-10"); await tick();
    await members(g, 1, "2027-07-20");
    await sql()`update gymdost.members set due_date = '2027-07-20' where gym_id = ${g.gymId}`;
    await sql()`update gymdost.invoices set status = 'paid' where gym_id = ${g.gymId}`;
    await at("2027-07-10"); await tick();
    await sql()`update gymdost.invoices set status = 'paid' where gym_id = ${g.gymId}`;
    await sql()`update gymdost.members set due_date = '2027-08-20' where gym_id = ${g.gymId} and id in (select id from gymdost.members where gym_id = ${g.gymId} limit 100)`;
    await sql()`update gymdost.members set archived_at = '2027-08-01T00:00:00Z' where gym_id = ${g.gymId} and due_date = '2027-07-20'`;
    await at("2027-08-10"); await tick();
    const [a, b, c] = await invoices(g);
    expect(a).toMatchObject({ plan: "starter", amount: 4500, note: "" });
    expect(b).toMatchObject({ plan: "standard", amount: 8500, active_members: 151, note: "You had 151 active members on this day, so this month is on Standard." });
    expect(c).toMatchObject({ plan: "starter", amount: 4500, active_members: 100, note: "You had 100 active members on this day, so this month is on Starter." });
    expect((await sub(g)).plan).toBe("starter");
  });
  it("adds the door to a Starter bill while a machine is switched on, and says so", async () => {
    const g = await newGym("Door On Starter");
    await trialEnds(g, "2027-06-10T10:00:00+05:00");
    await at("2027-06-09");
    await g.owner.ok("POST", "/api/devices", { serial: `ST${Date.now()}`, name: "Main door" });
    expect((await g.owner.ok("GET", "/api/billing")).estimate).toEqual({ plan: "starter", amount: 6500, doorFee: 2000, on: "2027-06-10" });
    await at("2027-06-10"); await tick();
    expect((await invoices(g))[0]).toMatchObject({ plan: "starter", amount: 6500, note: "Includes PKR 2,000 for the fingerprint door." });
    await sql()`update gymdost.devices set active = false where gym_id = ${g.gymId}`;
    await sql()`update gymdost.invoices set status = 'paid' where gym_id = ${g.gymId}`;
    await at("2027-07-10"); await tick();
    expect((await invoices(g))[1]).toMatchObject({ plan: "starter", amount: 4500, note: "" });
  });
});

describe("late payment", () => {
  let g: TestGym;
  beforeAll(async () => {
    await setClock(null);
    g = await newGym("Late Gym");
    await trialEnds(g, "2027-01-01T10:00:00+05:00"); // due 8 Jan, late from the 9th, stopped on the 19th
    await members(g, 1, "2027-01-25", { name: "Paid Up" });
    await members(g, 1, "2027-01-01", { name: "Not Paid" });
    await at("2027-01-01"); await tick();
  });
  const access = async () => Object.fromEntries((await sql().begin(async (tx) => {
    await tx`select set_config('search_path', 'gymdost', true), set_config('app.now', ${clock}, true)`;
    return tx`select m.name, s.access, s.access_reason from member_state s join members m on m.id = s.member_id where s.gym_id = ${g.gymId}`;
  })).map((r) => [r.name, r.access]));
  let clock = "";
  const go = async (day: string) => { clock = `${day}T12:00:00+05:00`; await at(day); await tick(); };

  it("goes late the day after the due date and stops 10 days later, not a day sooner", async () => {
    await go("2027-01-08"); expect((await sub(g)).status).toBe("active");
    await go("2027-01-09"); expect((await sub(g)).status).toBe("past_due");
    await go("2027-01-18"); expect((await sub(g)).status).toBe("past_due");
    expect((await g.owner.patch("/api/gym", { area: "Still works" })).status).toBe(200);
    await go("2027-01-19"); expect((await sub(g)).status).toBe("suspended");
  });
  it("lets a stopped gym read but not write", async () => {
    await go("2027-01-19");
    expect((await g.owner.get("/api/staff")).status).toBe(200);
    expect((await g.owner.get("/api/billing")).status).toBe(200);
    expect((await g.owner.patch("/api/gym", { area: "Nope" })).status).toBe(402);
    expect((await g.owner.ok("GET", "/api/me")).locked).toContain("export");
  });
  it("never locks out members who were paid up, however long the gym owes us", async () => {
    await go("2027-01-19");
    expect(await access()).toEqual({ "Paid Up": true, "Not Paid": false });
    await go("2027-05-01"); // "Paid Up" is now months past their date, but nobody could record a fee
    expect(await access()).toEqual({ "Paid Up": true, "Not Paid": false });
  });
  it("makes no more invoices while stopped", async () => {
    await go("2027-05-01");
    expect(await invoices(g)).toHaveLength(1);
  });
  it("opens at once when paid, with a month from today and a week for the desk to catch up", async () => {
    await go("2027-05-01");
    const [i] = await invoices(g);
    const r = await sendWebhook(pay(i.id), "2027-05-01T12:00:00+05:00");
    expect(await r.json()).toEqual({ outcome: "paid" });
    expect(await sub(g)).toMatchObject({ status: "active", start: "2027-05-01", end: "2027-06-01" });
    expect((await g.owner.patch("/api/gym", { area: "Back" })).status).toBe(200);
    await go("2027-05-08"); expect((await access())["Paid Up"]).toBe(true);
    await go("2027-05-09"); expect((await access())["Paid Up"]).toBe(false); // the normal rule again
    await go("2027-06-01"); expect(await invoices(g)).toHaveLength(2);
  });
});

describe("paying by transfer", () => {
  let g: TestGym, h: TestGym, inv: string, other: string;
  beforeAll(async () => {
    await setClock(null);
    g = await newGym("Transfer Gym"); h = await newGym("Other Payer");
    for (const x of [g, h]) await trialEnds(x, "2027-02-01T10:00:00+05:00");
    await at("2027-02-01"); await tick();
    inv = (await invoices(g))[0].id; other = (await invoices(h))[0].id;
  });
  beforeEach(() => at("2027-02-01"));
  it("is for the owner only, and never for another gym's invoice", async () => {
    for (const role of ["manager", "receptionist", "trainer"] as const) {
      const c = await g.staff(role);
      expect((await c.get("/api/billing")).status, role).toBe(403);
      expect((await c.post(`/api/billing/invoices/${inv}/submit`, { ref: "ABC12345", method: "bank" })).status, role).toBe(403);
      for (const p of ["cancel", "restart"]) expect((await c.post(`/api/billing/${p}`, {})).status, `${role} ${p}`).toBe(403);
      expect((await c.get(`/api/billing/invoices/${inv}`)).status).toBe(403);
    }
    expect((await g.owner.get(`/api/billing/invoices/${other}`)).status).toBe(404);
    expect((await g.owner.post(`/api/billing/invoices/${other}/submit`, { ref: "ABC12345", method: "bank" })).status).toBe(404);
  });
  it("takes a transaction ID once, however it's typed, even at the same moment", async () => {
    expect((await g.owner.post(`/api/billing/invoices/${inv}/submit`, { ref: "--", method: "bank" })).error?.code).toBe("bad_ref");
    const both = await Promise.all([g.owner, h.owner].map((o, n) => o.post(`/api/billing/invoices/${n ? other : inv}/submit`, { ref: n ? "ft 99-0011" : "FT990011", method: "raast" })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(both.find((r) => r.status === 409)?.error?.code).toBe("duplicate_ref");
    const winner = both[0].status === 200 ? g : h;
    expect((await winner.owner.ok("GET", "/api/billing")).invoices[0].status).toBe("submitted");
    expect((await winner.owner.post(`/api/billing/invoices/${winner === g ? inv : other}/submit`, { ref: "FT770022", method: "raast" })).error?.code).toBe("already_submitted");
  });
  it("doesn't stop a gym whose transfer we haven't checked yet", async () => {
    await sql()`update gymdost.invoices set status = 'submitted', ref = 'WAIT0001', ref_norm = 'WAIT0001' where id = ${inv}`;
    await at("2027-02-25"); await tick();
    expect((await sub(g)).status).toBe("active");
  });
  it("shows a clear placeholder while Nafaro's account isn't set up", async () => {
    expect((await g.owner.ok("GET", "/api/billing")).payTo.configured).toBe(false);
  });
});

describe("the online provider (test money)", () => {
  let g: TestGym, inv: string;
  const T = "2027-02-01T12:00:00+05:00";
  beforeAll(async () => {
    await setClock(null);
    g = await newGym("Online Gym");
    await trialEnds(g, "2027-02-01T10:00:00+05:00");
    await at("2027-02-01"); await tick();
    inv = (await invoices(g))[0].id;
  });
  beforeEach(() => at("2027-02-01"));
  it("refuses unsigned, altered and old messages, and unknown companies", async () => {
    const body = pay(inv);
    expect((await sendWebhook(body, T, "0".repeat(64))).status).toBe(401);
    const t = Math.floor(Date.parse(T) / 1000);
    expect((await sendWebhook(body.replace("4500", "1"), T, signTestWebhook(body, t))).status).toBe(401);
    expect((await sendWebhook(body, "2027-02-01T11:00:00+05:00")).status).toBe(401);
    expect((await fetch(`${BASE()}/api/billing/webhook/safepay`, { method: "POST", body })).status).toBe(404);
    expect((await invoices(g))[0].status).toBe("open");
  });
  it("keeps a wrong amount for a person to look at and doesn't mark it paid", async () => {
    const body = JSON.stringify({ ...JSON.parse(pay(inv)), eventId: "evt_short", amount: 100 });
    expect(await (await sendWebhook(body, T)).json()).toEqual({ outcome: "wrong_amount" });
    expect((await invoices(g))[0].status).toBe("open");
  });
  it("counts a repeated message once, even when copies arrive together", async () => {
    const all = await Promise.all([1, 2, 3, 4].map(() => sendWebhook(pay(inv), T).then((r) => r.json())));
    expect(all.filter((r) => r.outcome === "paid")).toHaveLength(1);
    expect(all.filter((r) => r.duplicate)).toHaveLength(3);
    const lines = await sql()`select 1 from gymdost.audit where gym_id = ${g.gymId} and action = 'Nafaro invoice paid'`;
    expect(lines).toHaveLength(1);
    // a second real payment for the same invoice is kept for a refund, not swallowed
    const again = JSON.stringify({ ...JSON.parse(pay(inv)), eventId: "evt_second" });
    expect(await (await sendWebhook(again, T)).json()).toEqual({ outcome: "already_paid" });
  });
  it("can't be on for a real site", () => {
    const old = { ...process.env };
    try {
      expect(testMoneyAllowed()).toBe(true);
      process.env.APP_URL = "https://gymdost.example";
      expect(testMoneyAllowed()).toBe(false);
      process.env.APP_URL = "http://127.0.0.1:3000"; process.env.VERCEL = "1";
      expect(testMoneyAllowed()).toBe(false);
      delete process.env.VERCEL; (process.env as any).NODE_ENV = "production"; delete process.env.ALLOW_TEST_CLOCK;
      expect(testMoneyAllowed()).toBe(false);
    } finally { Object.assign(process.env, old); delete process.env.VERCEL; }
  });
});

describe("changing and leaving", () => {
  const paid = (g: TestGym) => sql()`update gymdost.invoices set status = 'paid' where gym_id = ${g.gymId}`;
  it("keeps a gym that cancels early for its first six months, then ends it and keeps everything", async () => {
    const g = await newGym("Leaving Gym");
    await members(g, 3, "2027-02-10");
    await trialEnds(g, "2027-01-31T10:00:00+05:00");
    await at("2027-01-31"); await tick(); await paid(g);
    expect((await g.owner.ok("GET", "/api/billing")).endsOn).toBe("2027-07-31");
    await g.owner.ok("POST", "/api/billing/cancel", { reason: "Closing for repairs" });
    expect((await g.owner.ok("GET", "/api/billing")).estimate).toMatchObject({ on: "2027-02-28" }); // still invoiced
    for (const day of ["2027-02-28", "2027-03-31", "2027-04-30", "2027-05-31", "2027-06-30"]) { await at(day); await tick(); await paid(g); }
    expect(await invoices(g)).toHaveLength(6);
    expect((await g.owner.ok("GET", "/api/billing")).estimate).toBeNull();
    await at("2027-07-30"); await tick();
    expect(await sub(g)).toMatchObject({ status: "active", cancel_at_period_end: true });
    await at("2027-07-31"); await tick();
    expect((await sub(g)).status).toBe("cancelled");
    expect((await g.owner.patch("/api/gym", { area: "x" })).status).toBe(402);
    await at("2027-10-15"); await tick();
    expect(await invoices(g)).toHaveLength(6);
    expect(await g.owner.ok("POST", "/api/billing/restart")).toEqual({ payFirst: false });
    expect(await sub(g)).toMatchObject({ status: "active", start: "2027-10-15", end: "2027-11-15" });
    expect((await invoices(g))[6]).toMatchObject({ start: "2027-10-15", due: "2027-10-22", active_members: 0, amount: 4500 });
    expect((await g.owner.ok("GET", "/api/billing")).endsOn).toBe("2027-11-15"); // the six months are behind it
    expect((await sql()`select count(*)::int as n from gymdost.members where gym_id = ${g.gymId}`)[0].n).toBe(3);
  });
  it("ends a later cancellation with the month, and one in the trial with the trial", async () => {
    const g = await newGym("Later Gym"), t = await newGym("Trial Leaver");
    for (const x of [g, t]) await trialEnds(x, "2027-02-01T10:00:00+05:00");
    await t.owner.ok("POST", "/api/billing/cancel", {});
    for (const m of ["02", "03", "04", "05", "06", "07", "08"]) { await at(`2027-${m}-01`); await tick(); await paid(g); }
    expect((await sub(t)).status).toBe("cancelled"); expect(await invoices(t)).toHaveLength(0);
    await at("2027-08-10");
    await g.owner.ok("POST", "/api/billing/cancel", {});
    expect((await g.owner.ok("GET", "/api/billing"))).toMatchObject({ endsOn: "2027-09-01", estimate: null });
    await at("2027-09-01"); await tick();
    expect((await sub(g)).status).toBe("cancelled"); expect(await invoices(g)).toHaveLength(7);
  });
  it("lets the owner change their mind", async () => {
    const g = await newGym("Unsure Gym");
    await g.owner.ok("POST", "/api/billing/cancel", {});
    await g.owner.ok("POST", "/api/billing/restart");
    await trialEnds(g, "2027-02-01T10:00:00+05:00");
    await at("2027-02-01"); await tick();
    expect((await sub(g)).status).toBe("active");
  });
  it("asks for the old invoice first, so leaving and coming back isn't a way round paying", async () => {
    const g = await newGym("Dodging Gym");
    await trialEnds(g, "2027-02-01T10:00:00+05:00");
    await at("2027-02-01"); await tick();
    await g.owner.ok("POST", "/api/billing/cancel", {});
    await at("2027-02-20"); await tick(); expect((await sub(g)).status).toBe("suspended");
    await at("2027-03-01"); await tick(); expect((await sub(g)).status).toBe("cancelled");
    expect(await g.owner.ok("POST", "/api/billing/restart")).toEqual({ payFirst: true });
    expect((await sub(g)).status).toBe("suspended");
    const [i] = await invoices(g);
    await g.owner.ok("POST", `/api/billing/invoices/${i.id}/submit`, { ref: "COMEBACK1", method: "bank" });
    expect((await sub(g)).status).toBe("suspended"); // typing an ID isn't paying
    await sendWebhook(pay(i.id), "2027-03-01T12:00:00+05:00");
    expect(await sub(g)).toMatchObject({ status: "active", start: "2027-03-01", end: "2027-04-01" });
  });
  it("one gym's odd data doesn't hold up the others", async () => {
    const bad = await newGym("Broken Gym"), good = await newGym("Fine Gym");
    for (const x of [bad, good]) await trialEnds(x, "2027-02-01T10:00:00+05:00");
    await sql().unsafe(`create function gymdost.break_one() returns trigger language plpgsql as $$ begin if new.gym_id = '${bad.gymId}' then raise exception 'broken on purpose'; end if; return new; end $$;
      create trigger break_one before insert on gymdost.invoices for each row execute function gymdost.break_one()`);
    await at("2027-02-01");
    const r = await (await fetch(`${BASE()}/api/jobs/tick?job=billing`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } })).json();
    expect(r.billing.failed).toContain("Billing failed for 1");
    expect(await invoices(good)).toHaveLength(1);
    await sql().unsafe("drop trigger break_one on gymdost.invoices; drop function gymdost.break_one()");
    await tick();
    expect(await invoices(bad)).toHaveLength(1);
  });
});
