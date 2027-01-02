import { readdirSync } from "node:fs";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { makeAdmin } from "../scripts/make-admin";
import { visitSource } from "../src/lib/leads";
import { PRICING } from "../src/lib/pricing";
import { totpAt } from "../src/server/crypto";
import { withGym } from "../src/server/db";
import { activate, BASE, Client, newGym, newPhone, PASSWORD, sql } from "./helpers/client";

let admin: Client;
const PHONE = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36";
const visit = { source: "", medium: "", campaign: "", content: "", click: "", from: "", page: "/" };
const signUp = async (gymName: string, more: object = {}) => {
  const c = new Client("owner"), phone = newPhone();
  const g = await c.ok("POST", "/api/auth/signup", { name: "Olive Owner", gymName, area: "Johar Town", city: "Lahore", phone, email: "", password: PASSWORD, acceptTerms: true, ...more });
  return { c, phone, id: g.id as string };
};
const decide = (id: string, body: object) => admin.post(`/api/admin/signups/${id}`, body);
const list = () => admin.ok("GET", "/api/admin/signups");

beforeAll(async () => {
  const r = await makeAdmin(process.env.DATABASE_URL!, { who: `approver${Date.now()}@example.com`, name: "Approving Person", appUrl: BASE() });
  admin = new Client("admin");
  await admin.ok("POST", "/api/auth/link", { token: r.link!.split("/link/")[1], password: PASSWORD });
  const { secret } = await admin.ok("POST", "/api/account/totp", { password: PASSWORD });
  await admin.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
});
beforeEach(() => sql()`delete from gymdost.rate_limits`);

describe("a new account waits", () => {
  it("sees the waiting page and nothing else, by any route", async () => {
    const { c, id, phone } = await signUp("Waiting Gym");
    const me = await c.ok("GET", "/api/me");
    expect(me).toMatchObject({ gym: null, role: null, gyms: [], subscription: null, waiting: { gym: "Waiting Gym", state: "waiting" } });
    for (const p of ["/app", "/app/members", "/app/settings"]) { const r = await c.raw("GET", p), html = await r.text(); expect(r.headers.get("location") ?? html, p).toContain("/waiting"); expect(html, p).not.toContain("Johar Town"); }
    expect(await (await c.raw("GET", "/waiting")).text()).toContain("waiting for our team to activate it");
    expect((await c.raw("GET", "/login")).headers.get("location")).toBe("/waiting");

    // Every route of a gym there is, read from the folders so a new one is covered by itself
    const open = ["account", "admin", "auth", "chat", "health", "jobs", "leads", "me", "pay", "test", "visit"];
    const routes = (dir: string): string[] => readdirSync(`src/app/api/${dir}`, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? routes(`${dir}/${f.name}`) : f.name === "route.ts" ? [dir] : []));
    const all = readdirSync("src/app/api").filter((d) => !open.includes(d)).flatMap(routes);
    expect(all.length).toBeGreaterThan(30);
    let tried = 0;
    for (const r of all) {
      if (/billing\/webhook|checkins\/(qr|entrance)/.test(r)) continue; // for payment companies and members, who aren't signed in
      const path = `/api/${r.replace("[what]", "members").replace(/\[\w+\]/g, id)}`, methods = (await import("node:fs")).readFileSync(`src/app/api/${r}/route.ts`, "utf8").match(/export const (GET|POST|PATCH|PUT|DELETE)/g)!.map((m) => m.split(" ")[2]);
      for (const m of methods) {
        const a = await c.call(m, path, m === "GET" || m === "DELETE" ? undefined : {}); tried++;
        expect([a.status, a.error?.code], `${m} ${path}`).toEqual([403, "not_activated"]);
      }
    }
    expect(tried).toBeGreaterThan(40);

    // Signing in again changes nothing, nor does choosing the gym by hand
    const again = new Client(); await again.ok("POST", "/api/auth/login", { identifier: phone, password: PASSWORD });
    expect((await again.get("/api/members")).error?.code).toBe("not_activated");
    expect((await again.post("/api/account/gym", { gymId: id })).status).toBe(404);
  });
  it("is kept out by the database as well", async () => {
    const { id } = await signUp("Database Gym"), [u] = await sql()`select user_id from gymdost.staff where gym_id = ${id}`;
    const seen = () => withGym({ userId: u.user_id, gymId: id }, async (tx) => [(await tx`select 1 from gyms`).length, (await tx`select 1 from plans`).length, (await tx`select my_role() as r`)[0].r]);
    expect(await seen()).toEqual([0, 0, null]);
    await activate(id);
    expect(await seen()).toEqual([1, 1, "owner"]);
  });
  it("starts no trial, no invoice and no reminder", async () => {
    const { id } = await signUp("Quiet Gym");
    await sql()`update gymdost.gyms set created_at = now() - interval '60 days' where id = ${id}`;
    for (const job of ["billing", "reminders", "summary"]) expect((await fetch(`${BASE()}/api/jobs/tick?job=${job}`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } })).status).toBe(200);
    expect(await sql()`select 1 from gymdost.subscriptions where gym_id = ${id}`).toHaveLength(0);
    expect(await sql()`select 1 from gymdost.invoices where gym_id = ${id}`).toHaveLength(0);
  });
  it("doesn't shut somebody out of another gym they work in", async () => {
    const g = await newGym("Busy Gym"), { c, phone, id } = await signUp("Side Gym");
    const inv = await g.owner.ok("POST", "/api/staff", { name: "Helper", phone, role: "receptionist" });
    await c.ok("POST", "/api/auth/link", { token: inv.url.split("/link/")[1], password: PASSWORD });
    expect(await c.ok("GET", "/api/me")).toMatchObject({ gym: { name: "Busy Gym" }, waiting: null, gyms: [{ name: "Busy Gym" }] });
    const again = new Client(); await again.ok("POST", "/api/auth/login", { identifier: phone, password: PASSWORD });
    expect((await again.ok("GET", "/api/me")).gym.name).toBe("Busy Gym");
    await decide(id, { action: "activate" });
    expect((await again.ok("GET", "/api/me")).gyms).toHaveLength(2);
  });
});

describe("the admin", () => {
  it("sees who waits, and where they came from", async () => {
    const { id, phone } = await signUp("Seen Gym", { email: `seen${Date.now()}@example.com`, visit: { ...visit, source: "instagram", medium: "paid", campaign: "launch", page: "/signup" } });
    await sql()`insert into gymdost.leads (name, gym, phone) values ('Olive', 'Seen Gym', ${`+92${phone.slice(1)}`})`;
    const mine = (await list()).waiting.find((s: any) => s.id === id);
    expect(mine).toMatchObject({ name: "Seen Gym", city: "Lahore", ownerName: "Olive Owner", ownerPhone: `+92${phone.slice(1)}`, source: "instagram / paid · campaign launch", askedDemoAt: expect.any(String) });
    expect((await admin.ok("GET", "/api/admin/overview")).waitingSignUps).toBeGreaterThan(0);
    expect((await admin.ok("GET", "/api/admin/gyms?q=seen"))).toEqual([]); // not a gym to bill or extend yet
    expect((await admin.post(`/api/admin/gyms/${id}/visit`, { reason: "Having a look" })).error?.code).toBe("not_activated");
    expect((await admin.post(`/api/admin/gyms/${id}/action`, { action: "extend_trial", days: 7, reason: "More time" })).status).toBe(404);
  });
  it("opens a gym with one press: in at once, 3 days from now however long it waited", async () => {
    const { c, id } = await signUp("Opened Gym");
    await sql()`update gymdost.gyms set created_at = now() - interval '9 days' where id = ${id}`;
    expect((await decide(id, { action: "activate" })).status).toBe(200);
    const me = await c.ok("GET", "/api/me"); // the same sign-in as before
    expect(me).toMatchObject({ gym: { name: "Opened Gym" }, role: "owner", waiting: null, subscription: { status: "trialing" } });
    expect(PRICING.trialDays).toBe(3);
    expect((Date.parse(me.subscription.trialEndsAt) - Date.now()) / 86_400_000).toBeCloseTo(3, 1);
    expect((await c.raw("GET", "/app")).status).toBe(200);
    expect((await c.raw("GET", "/waiting")).headers.get("location")).toBe("/app");
    expect((await decide(id, { action: "activate" })).error?.code).toBe("already");
    expect((await decide(id, { action: "decline", reason: "Changed my mind" })).status).toBe(409);
    expect((await list()).opened[0]).toMatchObject({ id, approval: "open" });
    expect((await c.ok("GET", "/api/audit")).items?.[0] ?? (await sql()`select action from gymdost.audit where gym_id = ${id} order by id desc limit 1`)[0]).toMatchObject({ action: "Activated this gym" });
  });
  it("two presses at once start one trial", async () => {
    const { id } = await signUp("Twice Gym");
    expect((await Promise.all([decide(id, { action: "activate" }), decide(id, { action: "activate" })])).map((r) => r.status).sort()).toEqual([200, 409]);
  });
  it("turns one down with a reason only the team sees, and can still open it", async () => {
    const { c, id } = await signUp("Doubtful Gym");
    expect((await decide(id, { action: "decline", reason: "" })).status).toBe(422);
    await decide(id, { action: "decline", reason: "Number belongs to nobody" });
    expect((await c.ok("GET", "/api/me")).waiting).toEqual({ gym: "Doubtful Gym", state: "declined" });
    const page = await (await c.raw("GET", "/waiting")).text();
    expect(page).toContain("opened this account"); expect(page).not.toContain("belongs to nobody");
    expect((await c.get("/api/members")).error?.code).toBe("not_activated");
    expect((await list()).declined.find((s: any) => s.id === id).declinedReason).toBe("Number belongs to nobody");
    await decide(id, { action: "activate" });
    expect((await c.ok("GET", "/api/me")).gym.name).toBe("Doubtful Gym");
  });
  it("is the only one who can", async () => {
    const g = await newGym("Curious Gym"), { c, id } = await signUp("Sneaky Gym");
    for (const who of [g.owner, c]) expect((await who.post(`/api/admin/signups/${id}`, { action: "activate" })).status).toBe(404);
    expect((await new Client().post(`/api/admin/signups/${id}`, { action: "activate" })).status).toBe(401);
  });
});

describe("counting", () => {
  const open = (body: object, browser = PHONE, who = new Client()) => who.call("POST", "/api/visit", { page: "/", arrived: true, visit, ...body }, { "user-agent": browser });
  const rows = () => sql()`select page, source, device, visits, views from gymdost.site_visits order by page, source`;
  it("adds up visits by page and place, and keeps nothing about the visitor", async () => {
    await sql()`delete from gymdost.site_visits`;
    await open({ visit: { ...visit, from: "l.instagram.com" } }); await open({ visit: { ...visit, source: "instagram" } });
    await open({ page: "/pricing", arrived: false });
    await open({ page: "/app/members" }); await open({ page: "/p/secret" }); await open({}, "Googlebot/2.1"); await open({}, ""); // not pages of the website, or not people
    await open({}, PHONE, admin);
    expect([...(await rows())]).toEqual([{ page: "/", source: "instagram", device: "phone", visits: 2, views: 2 }, { page: "/pricing", source: "direct", device: "phone", visits: 0, views: 1 }]);
    const columns = await sql()`select column_name from information_schema.columns where table_schema = 'gymdost' and table_name = 'site_visits' order by 1`;
    expect(columns.map((c) => c.column_name)).toEqual(["day", "device", "page", "source", "views", "visits"]);
  });
  it("knows the usual places", () => {
    const s = (v: object) => visitSource({ source: "", medium: "", click: "", from: "", ...v });
    expect([s({}), s({ from: "www.google.com" }), s({ source: "google", medium: "cpc" }), s({ click: "google", from: "www.google.com" }), s({ from: "m.facebook.com" }), s({ source: "fb" }), s({ from: "t.co" }), s({ from: "web.whatsapp.com" }), s({ from: "chatgpt.com" }), s({ source: "flyer" }), s({ from: "netflix.com" })])
      .toEqual(["direct", "google", "google_ads", "google_ads", "facebook", "facebook", "x", "whatsapp", "ai", "other", "other"]);
  });
  it("shows visits, sign-ups and how much each gym uses its dashboard", async () => {
    const before = await admin.ok("GET", "/api/admin/usage?days=7");
    const g = await newGym("Keen Gym"), desk = await g.staff("receptionist");
    await g.owner.ok("GET", "/api/me"); await g.owner.ok("GET", "/api/me"); await desk.ok("GET", "/api/me");
    await g.owner.ok("POST", "/api/members", { name: "Ali Khan", phone: newPhone(), planId: g.planId, joinDate: "2026-12-01", dueDate: "2027-02-01", optIn: false, lang: "en" });
    await sql()`insert into gymdost.use_days (gym_id, user_id, day) select gym_id, user_id, day - 2 from gymdost.use_days where gym_id = ${g.gymId}`;
    await open({ visit: { ...visit, from: "www.tiktok.com" } });
    const u = await admin.ok("GET", "/api/admin/usage?days=7");
    expect(u.byDay).toHaveLength(7);
    expect(u.byDay[6].signUps - before.byDay[6].signUps).toBe(1); expect(u.byDay[6].visits - before.byDay[6].visits).toBe(1);
    expect(u.sources).toContainEqual({ source: "tiktok", n: 1 }); expect(u.phoneShare).toBe(100);
    expect(u.gyms.find((x: any) => x.id === g.gymId)).toMatchObject({ days: 2, people: 2, members: 1, payments: 0, last: u.byDay[6].day });
    expect((await admin.ok("GET", "/api/admin/usage?days=999")).days).toBe(30);
    await admin.ok("GET", "/api/me");
    expect(await sql()`select 1 from gymdost.use_days d join gymdost.users u on u.id = d.user_id where u.is_platform_admin`).toHaveLength(0);
  });
});
