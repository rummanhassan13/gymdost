import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { makeAdmin } from "../scripts/make-admin";
import { totpAt } from "../src/server/crypto";
import { BASE, Client, newGym, newPhone, PASSWORD, setClock, sql, type TestGym } from "./helpers/client";
import { form, picture } from "./helpers/receipts";

/*
 * How long people stay signed in, and that every way of losing access still works at once on the phone app's long sign-ins.
 * Sign-ins follow the real clock, not the one tests can move (a gym's test month must not sign everybody out),
 * so time passes here by moving the dates of the session itself.
 */
const DAY = 86_400;
const KEY = "gd_session";
const ASK = "/api/account/app-session";
const hash = (v: string) => createHash("sha256").update(v).digest("hex");
const row = async (c: Client) => (await sql()`select *, extract(epoch from expires_at - created_at)::int as life from gymdost.sessions where token_hash = ${hash(c.cookies.get(KEY)!)}`)[0];
/** As if this much time had passed for one session. */
const later = async (c: Client, o: { signedIn?: number; used?: number }) => {
  const s = await row(c);
  if (o.signedIn) await sql()`update gymdost.sessions set created_at = created_at - make_interval(days => ${o.signedIn}), expires_at = expires_at - make_interval(days => ${o.signedIn}) where id = ${s.id}`;
  await sql()`update gymdost.sessions set last_seen_at = now() - make_interval(days => ${o.used ?? 0}) where id = ${s.id}`;
};
const status = async (c: Client) => (await c.get("/api/me")).status;
const copy = (c: Client) => { const d = new Client("copy"); d.cookies = new Map(c.cookies); return d; };
const login = async (phone: string, password = PASSWORD) => { const c = new Client(); await c.ok("POST", "/api/auth/login", { identifier: phone, password }); return c; };
/** Opens the installed app: asks to stay signed in, then uses the new key, as KeepSignedIn does. */
async function openApp(c: Client) {
  const r = await c.ok<{ kept: boolean }>("POST", ASK);
  if (r.kept) await c.ok("GET", "/api/me");
  return c;
}
beforeEach(() => sql()`delete from gymdost.rate_limits`);

describe("the installed app stays signed in", () => {
  it("60 days unused and a year at most, while a browser keeps 14 and 30", async () => {
    const g = await newGym("Long Gym"), web = g.owner, app = await openApp(await login(g.phone));
    expect(await row(web)).toMatchObject({ is_app: false, life: 30 * DAY });
    expect(await row(app)).toMatchObject({ is_app: true, life: 365 * DAY });

    await later(web, { used: 13 }); expect(await status(web)).toBe(200);
    await later(web, { used: 15 }); expect(await status(web)).toBe(401);
    const web2 = await login(g.phone);
    await later(web2, { signedIn: 31 }); expect(await status(web2)).toBe(401);

    await later(app, { used: 59 }); expect(await status(app)).toBe(200);
    expect(Date.now() - Date.parse((await row(app)).last_seen_at)).toBeLessThan(60_000); // opening it starts the 60 days again
    await later(app, { used: 61 }); expect(await status(app)).toBe(401);

    const old = await openApp(await login(g.phone));
    await later(old, { signedIn: 364 }); expect(await status(old)).toBe(200);
    await openApp(old); // asking again never moves the hard end
    await later(old, { signedIn: 2 }); expect(await status(old)).toBe(401);
  });

  it("counts the year from signing in, and sends a cookie that lasts as long, only readable by the server", async () => {
    const g = await newGym("Cookie Gym");
    await sql()`update gymdost.sessions set created_at = created_at - interval '12 hours', expires_at = expires_at - interval '12 hours' where id = ${(await row(g.owner)).id}`;
    const r = await g.owner.raw("POST", ASK), c = r.headers.getSetCookie()[0];
    expect(c).toMatch(/HttpOnly/i); expect(c).toMatch(/SameSite=lax/i); expect(c).toMatch(/Path=\//);
    const age = Number(c.match(/Max-Age=(\d+)/i)![1]);
    expect(age).toBeGreaterThan(364.5 * DAY - 120); expect(age).toBeLessThanOrEqual(364.5 * DAY);
    await g.owner.ok("GET", "/api/me");
    expect((await row(g.owner)).life).toBe(365 * DAY);
    // It has what it needs now: opening again changes nothing and sends no cookie
    expect((await g.owner.raw("POST", ASK)).headers.getSetCookie()).toEqual([]);
  });

  it("gives the phone a new key, and a copy of the browser's key gains nothing", async () => {
    const g = await newGym("Copied Gym"), stolen = copy(g.owner);
    await openApp(g.owner);
    expect(g.owner.cookies.get(KEY)).not.toBe(stolen.cookies.get(KEY));
    expect(await status(stolen)).toBe(200); // requests already on their way still arrive
    expect((await stolen.raw("POST", ASK)).headers.getSetCookie()).toEqual([]); // but it isn't handed the new key
    await sql()`update gymdost.sessions set old_token_until = now() - interval '1 second' where user_id = (select user_id from gymdost.staff where gym_id = ${g.gymId})`;
    expect(await status(stolen)).toBe(401);
    expect(await status(g.owner)).toBe(200);
  });

  it("gives the long life only soon after the password was typed, so an old key that was copied can't get it", async () => {
    const g = await newGym("Old Key Gym"), stolen = copy(g.owner);
    await later(g.owner, { signedIn: 2 });
    const r = await stolen.raw("POST", ASK);
    expect(await r.json()).toEqual({ kept: false }); expect(r.headers.getSetCookie()).toEqual([]);
    expect(await row(g.owner)).toMatchObject({ is_app: false, life: 30 * DAY, next_token_hash: null });
  });

  it("shows in the list of devices what took the sign-in over, not where it was made", async () => {
    const g = await newGym("Moved Gym");
    await sql()`update gymdost.sessions set ip = '203.0.113.9', user_agent = 'the old browser' where id = ${(await row(g.owner)).id}`;
    await openApp(g.owner);
    const s = await row(g.owner);
    expect(s.is_app).toBe(true); expect(s.ip).not.toBe("203.0.113.9"); expect(s.user_agent).not.toBe("the old browser");
  });

  it("turning on 2-step login signs the other devices out", async () => {
    const g = await newGym("Two Step Gym"), other = await openApp(await login(g.phone));
    const { secret } = await g.owner.ok("POST", "/api/account/totp", { password: PASSWORD });
    expect(await status(other)).toBe(200);
    await g.owner.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    expect(await status(other)).toBe(401); expect(await status(g.owner)).toBe(200);
  });

  it("an answer that never arrives signs nobody out and gives no longer life", async () => {
    const g = await newGym("Lost Answer Gym"), before = copy(g.owner);
    await copy(g.owner).ok("POST", ASK); // this phone never got the cookie
    expect(await status(before)).toBe(200);
    expect(await row(before)).toMatchObject({ is_app: false, life: 30 * DAY });
    await openApp(before); // the next opening does it
    expect(await row(before)).toMatchObject({ is_app: true, life: 365 * DAY });
  });

  it("windows and requests at the same moment never sign anyone out", async () => {
    const g = await newGym("Many Windows Gym"), tabs = Array.from({ length: 6 }, () => copy(g.owner));
    await Promise.all(tabs.flatMap((t, i) => [t.ok("POST", ASK), ...(i % 2 ? [t.get("/api/me")] : [])]));
    expect(new Set(tabs.map((t) => t.cookies.get(KEY))).size).toBe(1); // whichever answer comes last, the cookie is the same
    const all = await Promise.all([...tabs, ...tabs, copy(g.owner)].map(status)); // both keys, together
    expect(new Set(all)).toEqual(new Set([200]));
    expect(await row(tabs[0])).toMatchObject({ is_app: true, next_token_hash: null });
    expect(await sql()`select 1 from gymdost.sessions where gym_id = ${g.gymId}`).toHaveLength(1);
  });

  it("stays the app after a password change on that phone", async () => {
    const g = await newGym("New Password Gym"); await openApp(g.owner);
    await g.owner.ok("POST", "/api/account/password", { current: PASSWORD, next: "another horse 43" });
    expect(await row(g.owner)).toMatchObject({ is_app: true, life: 365 * DAY });
    expect(await status(g.owner)).toBe(200);
  });

  it("the nightly clean-up keeps an app that wasn't opened for a month", async () => {
    const g = await newGym("Holiday Gym"), app = await openApp(g.owner), web = await login(g.phone);
    await later(app, { used: 45 }); await later(web, { used: 31 });
    const { id } = await row(web);
    await fetch(`${BASE()}/api/jobs/tick?job=cleanup`, { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } });
    expect(await sql()`select 1 from gymdost.sessions where id = ${id}`).toHaveLength(0);
    expect(await status(app)).toBe(200);
  });
});

describe("who doesn't get the long sign-in", () => {
  it("platform admins, also on a phone that already had it", async () => {
    const g = await newGym("Later Admin Gym"), app = await openApp(g.owner);
    await makeAdmin(process.env.DATABASE_URL!, { who: g.phone, existing: true, appUrl: BASE() });
    try {
      expect(await status(app)).toBe(200);
      await later(app, { used: 15 }); expect(await status(app)).toBe(401);
      await later(app, { signedIn: 31 }); expect(await status(app)).toBe(401);
      const c = await login(g.phone), r = await c.raw("POST", ASK);
      expect(await r.json()).toEqual({ kept: false }); expect(r.headers.getSetCookie()).toEqual([]);
      expect(await row(c)).toMatchObject({ is_app: false, next_token_hash: null, life: 30 * DAY });
    } finally { await makeAdmin(process.env.DATABASE_URL!, { who: g.phone, remove: true }); }
  });
  it("someone who hasn't typed their code yet, or isn't signed in", async () => {
    const g = await newGym("Half In Gym");
    const { secret } = await g.owner.ok("POST", "/api/account/totp", { password: PASSWORD });
    await g.owner.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    const half = await login(g.phone);
    expect((await half.post(ASK)).status).toBe(401);
    expect(await row(half)).toMatchObject({ mfa_pending: true, is_app: false, next_token_hash: null, life: 600 });
    await half.ok("POST", "/api/auth/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000) + 1) });
    await openApp(half);
    expect(await row(half)).toMatchObject({ is_app: true, mfa_pending: false });
    expect((await new Client().post(ASK)).status).toBe(401);
  });
  it("another website, or something that isn't a browser", async () => {
    const g = await newGym("Origin Gym"), cookie = `${KEY}=${g.owner.cookies.get(KEY)}`;
    expect((await g.owner.call("POST", ASK, {}, { origin: "https://evil.example" })).status).toBe(403);
    expect((await fetch(BASE() + ASK, { method: "POST", headers: { cookie } })).status).toBe(403);
    expect(await row(g.owner)).toMatchObject({ is_app: false, next_token_hash: null });
  });
  it("and asking is limited", async () => {
    const g = await newGym("Asking Gym"), out: number[] = [];
    for (let i = 0; i < 31; i++) { const c = copy(g.owner); out.push((await c.post(ASK)).status); }
    expect(out.slice(0, 30)).toEqual(Array(30).fill(200)); expect(out[30]).toBe(429);
    expect(await status(g.owner)).toBe(200);
  });
});

describe("losing access is immediate on the app too", () => {
  let g: TestGym;
  const joined = async (role: "manager" | "receptionist" = "receptionist") => {
    const phone = newPhone(), inv = await g.owner.ok("POST", "/api/staff", { name: "Desk Person", phone, role });
    const c = new Client(role);
    await c.ok("POST", "/api/auth/link", { token: inv.url.split("/link/")[1], password: PASSWORD });
    return { app: await openApp(c), phone, staffId: inv.staffId as string };
  };
  beforeEach(async () => { g = await newGym("Access Gym"); });

  it("a new password signs out every other phone, whichever of its keys it holds", async () => {
    const app = await openApp(g.owner), stale = await login(g.phone), beforeKey = copy(stale), here = await login(g.phone);
    await openApp(stale);
    await here.ok("POST", "/api/account/password", { current: PASSWORD, next: "another horse 43" });
    expect([await status(app), await status(stale), await status(beforeKey), await status(here)]).toEqual([401, 401, 401, 200]);
  });
  it("a password link signs out every phone when it is used", async () => {
    const { app, staffId } = await joined();
    const { url } = await g.owner.ok("POST", `/api/staff/${staffId}/link`);
    expect(await status(app)).toBe(200);
    await new Client().ok("POST", "/api/auth/link", { token: url.split("/link/")[1], password: "another horse 43" });
    expect(await status(app)).toBe(401);
  });
  it("switching a staff member off closes the gym at once, on every kind of route", async () => {
    const { app, staffId } = await joined();
    expect((await app.get("/api/members")).status).toBe(200);
    await g.owner.ok("PATCH", `/api/staff/${staffId}`, { active: false });
    expect((await app.get("/api/members")).status).toBe(403);
    expect((await app.post("/api/members", { name: "Nobody" })).status).toBe(403);
    expect(await app.ok("GET", "/api/me")).toMatchObject({ gym: null, role: null });
    expect(await (await app.raw("GET", "/app/members")).text()).not.toContain("Access Gym");
    await openApp(app); expect((await app.get("/api/members")).status).toBe(403); // staying signed in gives no access back
  });
  it("changing to another gym leaves the first gym's data behind", async () => {
    const other = await newGym("Other Gym"), phone = newPhone();
    const a = await g.owner.ok("POST", "/api/staff", { name: "Two Gyms", phone, role: "manager" }), c = new Client();
    await c.ok("POST", "/api/auth/link", { token: a.url.split("/link/")[1], password: PASSWORD });
    const b = await other.owner.ok("POST", "/api/staff", { name: "Two Gyms", phone, role: "manager" });
    await new Client().ok("POST", "/api/auth/link", { token: b.url.split("/link/")[1], password: PASSWORD });
    await openApp(c);
    const m = await c.ok("POST", "/api/members", { name: "First Gym Member", planId: g.planId });
    await c.ok("POST", "/api/account/gym", { gymId: other.gymId });
    expect((await c.ok("GET", "/api/me")).gym.name).toBe("Other Gym");
    expect((await c.get(`/api/members/${m.id}`)).status).toBe(404);
    expect(await row(c)).toMatchObject({ is_app: true });
    // switched off in the gym it is in, the app can't go on there, and can't switch back to one it lost
    await g.owner.ok("PATCH", `/api/staff/${a.staffId}`, { active: false });
    expect((await c.post("/api/account/gym", { gymId: g.gymId })).status).toBe(404);
  });
  it("a disabled account is out", async () => {
    const app = await openApp(g.owner);
    await sql()`update gymdost.users set disabled = true where phone = ${`+92${g.phone.slice(1)}`}`;
    expect(await status(app)).toBe(401);
    expect((await app.post(ASK)).status).toBe(401);
  });
  it("“sign out the others” and signing out work with the old key and the waiting key as well", async () => {
    const app = await openApp(await login(g.phone));
    await g.owner.ok("DELETE", "/api/account/sessions");
    expect([await status(app), await status(g.owner)]).toEqual([401, 200]);

    const old = copy(g.owner), waiting = copy(g.owner);
    await waiting.ok("POST", ASK); // has the new key, hasn't used it yet
    await old.ok("POST", "/api/auth/logout"); // signs out at that same moment, with the old one
    expect([await status(waiting), await status(g.owner)]).toEqual([401, 401]);

    const again = await login(g.phone), late = copy(again);
    await openApp(again); await late.ok("POST", "/api/auth/logout");
    expect(await status(again)).toBe(401);
  });
});

describe("signed-in devices", () => {
  it("lists the app and the browsers, not ones that have ended, and signs out one of them", async () => {
    const g = await newGym("Devices Gym"), app = await openApp(await login(g.phone)), web = await login(g.phone), dead = await login(g.phone);
    await later(dead, { used: 15 });
    const list = await g.owner.ok<any[]>("GET", "/api/account/sessions");
    expect(list).toHaveLength(3);
    expect(list[0].current).toBe(true); expect(list.filter((d) => d.current)).toHaveLength(1);
    expect(list.filter((d) => d.app)).toHaveLength(1);
    expect(JSON.stringify(list)).not.toMatch(/token/i);
    const phone = list.find((d) => d.app);
    await g.owner.ok("DELETE", `/api/account/sessions/${phone.id}`);
    expect([await status(app), await status(web), await status(g.owner)]).toEqual([401, 200, 200]);
    expect((await g.owner.call("DELETE", `/api/account/sessions/${phone.id}`)).status).toBe(404);
    expect((await g.owner.call("DELETE", `/api/account/sessions/${list[0].id}`)).error?.code).toBe("this_device");
    expect(await status(g.owner)).toBe(200);
  });
  it("another person's device answers not found and stays signed in, also for their own gym's owner", async () => {
    const g = await newGym("Mine Gym"), desk = await openApp(await g.staff("receptionist")), stranger = await newGym("Stranger Gym");
    const [d] = await desk.ok<any[]>("GET", "/api/account/sessions");
    for (const c of [g.owner, stranger.owner]) expect(await c.call("DELETE", `/api/account/sessions/${d.id}`)).toMatchObject({ status: 404, error: { code: "not_found", message: "Device not found" } });
    expect((await g.owner.call("DELETE", "/api/account/sessions/not-an-id")).status).toBe(404);
    expect((await g.owner.call("DELETE", `/api/account/sessions/${d.id}`, undefined, { origin: "https://evil.example" })).status).toBe(403);
    expect((await new Client().call("DELETE", `/api/account/sessions/${d.id}`)).status).toBe(401);
    expect(await status(desk)).toBe(200);
  });
});

describe("what a browser may keep", () => {
  it("nothing: no page, answer, refusal or receipt picture under the sign-in may be stored", async () => {
    const g = await newGym("No Store Gym");
    const item = await (await g.owner.raw("POST", "/api/inbox", form(picture("jc-1.jpg")))).json();
    const [{ file_id }] = await sql()`select file_id from gymdost.inbox_items where id = ${item.id}`;
    for (const p of ["/app", "/app/members", "/app/account", "/app/more", "/api/me", "/api/members", "/api/account/sessions", `/api/files/${file_id}`, "/api/export/members", `/api/members/${g.gymId}`]) {
      const r = await g.owner.raw("GET", p);
      expect(r.headers.get("cache-control"), `${p} ${r.status}`).toMatch(/no-store/);
    }
    let soft = await g.owner.raw("GET", "/app/members", undefined, { rsc: "1" }); // what a tap on a menu link fetches
    if (soft.status === 307) soft = await g.owner.raw("GET", soft.headers.get("location")!.replace(BASE(), ""), undefined, { rsc: "1" });
    expect(soft.status).toBe(200); expect(soft.headers.get("content-type")).toMatch(/x-component/);
    expect(soft.headers.get("cache-control")).toMatch(/no-store/);
    expect((await new Client().raw("GET", "/api/me")).headers.get("cache-control")).toMatch(/no-store/);
  });
  it("signing out ends the session, takes the cookie away and has the browser empty its cache", async () => {
    const g = await newGym("Clear Gym"), before = copy(g.owner);
    const r = await g.owner.raw("POST", "/api/auth/logout", {}, { "x-forwarded-proto": "https" });
    expect(r.status).toBe(200);
    expect(r.headers.get("clear-site-data")).toBe('"cache"');
    expect(r.headers.get("strict-transport-security")).toBeTruthy(); // the https rules still apply beside it
    expect(r.headers.getSetCookie().join()).toMatch(/gd_session=;.*(Max-Age=0|1970)/i);
    expect(await status(before)).toBe(401);
    const page = await before.raw("GET", "/app"); // Back, once the browser has to ask again
    expect(await page.text()).not.toContain("Clear Gym");
    expect((await new Client().raw("POST", "/api/auth/logout", {})).status).toBe(200); // already signed out isn't an error
  });
});

it("the test clock doesn't move how long people stay signed in", async () => {
  const g = await newGym("Clock Gym");
  try { await setClock(new Date(Date.now() + 100 * DAY * 1000).toISOString()); expect(await status(g.owner)).toBe(200); } finally { await setClock(null); }
});
