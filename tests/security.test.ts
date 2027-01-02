import { createHash } from "node:crypto";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeAdmin } from "../scripts/make-admin";
import { totpAt } from "../src/server/crypto";
import { BASE, Client, newGym, newPhone, PASSWORD, setClock, sql, type TestGym } from "./helpers/client";
import { addMember, form, picture } from "./helpers/receipts";

/*
 * One test for each hole found in the security review, written as the attack itself.
 * Most go over HTTP. The few that need to see an email or a log line call the server's code in this process,
 * where these two stand in for the parts of Next that only exist inside a request.
 */
const later: (() => unknown)[] = [];
vi.mock("next/server", () => ({ after: (fn: () => unknown) => { later.push(fn); } }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, set: () => {} }) }));

const DB = () => process.env.DATABASE_URL!;
const tokenOf = (url: string) => url.split("/link/")[1];
const intl = (phone: string) => `+92${phone.slice(1)}`;
const mailbox = () => `x${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
let n = 0;
const anIp = () => `198.51.${Math.floor(++n / 250) % 250}.${(n % 250) + 1}`;
/** What an ordinary web server in front of the app sends on: whatever the caller wrote, then the address it really saw. */
const via = (real: string, forged = anIp()) => ({ "x-forwarded-for": `${forged}, ${real}`, "x-real-ip": forged });
const signIn = (identifier: string, password: string, headers?: Record<string, string>) => new Client().call("POST", "/api/auth/login", { identifier, password }, headers);
const openLink = (url: string, password: string, c = new Client()) => c.post("/api/auth/link", { token: tokenOf(url), password });
const userOf = async (phone: string) => (await sql()`select * from gymdost.users where phone = ${intl(phone)}`)[0];

/** Runs `fn` with email switched on and returns what would have been sent. */
async function mailsOf(fn: () => Promise<unknown>) {
  const sent: { to: string[]; text: string }[] = [];
  vi.stubEnv("RESEND_API_KEY", "test"); vi.stubEnv("EMAIL_FROM", "Nafaro <a@example.com>");
  const real = globalThis.fetch;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (!String(url).startsWith("https://api.resend.com")) return real(url, init);
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ id: "1" });
  });
  try { await fn(); } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  return sent;
}

beforeEach(async () => { later.length = 0; await sql()`delete from gymdost.rate_limits`; });
afterEach(() => setClock(null));

describe("taking over somebody's account", () => {
  it("a gym that once typed your number with its own email can't reset your password later", async () => {
    const { requestReset } = await import("../src/server/services/accounts");
    const evil = await newGym("Evil Gym"), good = await newGym("Good Gym");
    const phone = newPhone(), theirs = mailbox();
    await evil.owner.ok("POST", "/api/staff", { name: "Bait", phone, email: theirs, role: "trainer" });
    const [early] = await mailsOf(() => requestReset(theirs)); // asked for before the victim joins, used after
    const inv = await good.owner.ok("POST", "/api/staff", { name: "Sana", phone, role: "manager" });
    expect((await openLink(inv.url, PASSWORD)).status).toBe(200);

    if (early) expect((await openLink(early.text.match(/http\S+/)![0], "attacker 12345")).status, "link asked for earlier").toBe(410);
    const [mail] = await mailsOf(() => requestReset(theirs));
    const c = new Client();
    if (mail) await openLink(mail.text.match(/http\S+/)![0], "attacker 12345", c);
    expect((await c.get("/api/me")).data?.gym?.name).toBeUndefined();
    expect((await signIn(phone, PASSWORD)).status).toBe(200);
  });

  it("a password link made earlier stops working once the person joins another gym or changes the password", async () => {
    const a = await newGym("First Gym"), b = await newGym("Second Gym");
    const phone = newPhone();
    const inv = await a.owner.ok("POST", "/api/staff", { name: "Hira", phone, role: "receptionist" });
    const hira = new Client();
    await hira.ok("POST", "/api/auth/link", { token: tokenOf(inv.url), password: PASSWORD });
    const kept = await a.owner.ok("POST", `/api/staff/${inv.staffId}/link`);
    const second = await b.owner.ok("POST", "/api/staff", { name: "Hira", phone, role: "manager" });
    expect((await openLink(second.url, PASSWORD)).status).toBe(200);
    expect((await openLink(kept.url, "attacker 12345")).status).toBe(410);

    const c = await newGym("Third Gym"), p2 = newPhone();
    const inv2 = await c.owner.ok("POST", "/api/staff", { name: "Omar", phone: p2, role: "receptionist" });
    const omar = new Client();
    await omar.ok("POST", "/api/auth/link", { token: tokenOf(inv2.url), password: PASSWORD });
    const kept2 = await c.owner.ok("POST", `/api/staff/${inv2.staffId}/link`);
    await omar.ok("POST", "/api/account/password", { current: PASSWORD, next: "another horse 43" });
    expect((await openLink(kept2.url, "attacker 12345")).status).toBe(410);
  });

  it("nobody becomes a Nafaro admin by inviting, or signing up as, the person who is about to be one", async () => {
    const evil = await newGym("Evil Admin Gym");
    // 1. The admin was made and hasn't opened their link yet.
    const first = newPhone();
    const made = await makeAdmin(DB(), { who: first, name: "Real Admin", appUrl: BASE() });
    const trap = await evil.owner.ok("POST", "/api/staff", { name: "Bait", phone: first, role: "trainer" });
    expect((await openLink(trap.url, "attacker 12345")).status).toBe(401);
    const copy = { name: "Copy Cat", gymName: "Copy", area: "", city: "", phone: first, email: "", password: "attacker 12345", acceptTerms: true };
    await sql()`update gymdost.auth_tokens set expires_at = now() where user_id = ${(await userOf(first)).id} and kind = 'invite'`;
    expect((await new Client().post("/api/auth/signup", copy)).status).toBe(409);
    expect((await openLink(made.link!, PASSWORD)).status).toBe(200);

    // 2. A gym typed the number, with its own email, before the admin was made.
    const second = newPhone(), theirs = mailbox();
    const early = await evil.owner.ok("POST", "/api/staff", { name: "Bait", phone: second, email: theirs, role: "trainer" });
    const made2 = await makeAdmin(DB(), { who: second, name: "Real Admin", appUrl: BASE() });
    expect((await openLink(early.url, "attacker 12345")).status).toBe(410);
    expect(await userOf(second)).toMatchObject({ email: null, name: "Real Admin" });
    expect((await openLink(made2.link!, PASSWORD)).status).toBe(200);

    // 3. Somebody signed up with the number first. The script must not hand them the admin area.
    const third = newPhone();
    await new Client().ok("POST", "/api/auth/signup", { ...copy, phone: third });
    await expect(makeAdmin(DB(), { who: third, name: "Real Admin", appUrl: BASE() })).rejects.toThrow(/Copy Cat[\s\S]*--existing/);
    expect((await userOf(third)).is_platform_admin).toBe(false);
    expect((await makeAdmin(DB(), { who: third, existing: true, appUrl: BASE() })).message).toMatch(/usual password/);
    await makeAdmin(DB(), { who: third, remove: true });
  });

  it("an invitation link isn't a way round the limit on guessing a password", async () => {
    const evil = await newGym("Guessing Gym"), victim = await newGym("Victim Gym");
    const statuses: number[] = [];
    let inv = await evil.owner.ok("POST", "/api/staff", { name: "Bait", phone: victim.phone, role: "trainer" });
    for (let i = 0; i < 10; i++) {
      if (i === 5) inv = await evil.owner.ok("POST", `/api/staff/${inv.staffId}/link`); // a fresh link doesn't help either
      statuses.push((await new Client().call("POST", "/api/auth/link", { token: tokenOf(inv.url), password: `guess number ${i}` }, via(anIp()))).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 401, 401, 401, 429, 429]);
  });
});

describe("who has an account", () => {
  it("inviting a number shows neither the person's own name nor whether they use 2-step login", async () => {
    const nosy = await newGym("Nosy Gym"), victim = await newGym("Private Gym");
    const { secret } = await victim.owner.ok("POST", "/api/account/totp", { password: PASSWORD });
    await victim.owner.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
    const inv = await nosy.owner.ok("POST", "/api/staff", { name: "Typed Name", phone: victim.phone, role: "trainer" });
    expect((await new Client().ok("GET", `/api/auth/link?token=${tokenOf(inv.url)}`)).name).toBe("Typed Name");
    const row = (await nosy.owner.ok("GET", "/api/staff")).find((s: any) => s.id === inv.staffId);
    expect(row).toMatchObject({ joined: false, twoStep: false });
  });

  it("the forgot-password answer is the same, and as quick, when the email company is down", async () => {
    const { POST } = await import("../src/app/api/auth/forgot/route");
    const email = mailbox(), phone = newPhone();
    await new Client().ok("POST", "/api/auth/signup", { name: "Has Mail", gymName: "Mail Gym", area: "", city: "", phone, email, password: PASSWORD, acceptTerms: true });
    vi.stubEnv("RESEND_API_KEY", "test"); vi.stubEnv("EMAIL_FROM", "a@example.com");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (u: string) => { calls.push(u); throw new Error("email company is down"); });
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const ask = (identifier: string) => POST(new Request(`${BASE()}/api/auth/forgot`, { method: "POST", body: JSON.stringify({ identifier }) }), { params: Promise.resolve({}) });
    try {
      const [known, unknown] = [await ask(email), await ask(mailbox())];
      expect(calls).toEqual([]); // nothing was sent before the answer
      expect([known.status, unknown.status]).toEqual([200, 200]);
      expect(await known.text()).toBe(await unknown.text());
      for (const f of later) await f();
      expect(calls).toHaveLength(1);
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); logged.mockRestore(); }
  });

  it("a number and an email of two different people can't be joined into one invitation", async () => {
    const g = await newGym("Mix Gym"), one = await newGym("One");
    const email = mailbox();
    await new Client().ok("POST", "/api/auth/signup", { name: "Two", gymName: "Two", area: "", city: "", phone: newPhone(), email, password: PASSWORD, acceptTerms: true });
    expect((await g.owner.post("/api/staff", { name: "Mix", phone: one.phone, email, role: "manager" })).error?.code).toBe("two_people");
  });

  it("a gym typing your number doesn't stop you from signing up", async () => {
    const other = await newGym("Typo Gym"), phone = newPhone();
    const inv = await other.owner.ok("POST", "/api/staff", { name: "Wrong Number", phone, role: "owner" });
    const me = { name: "Real Person", gymName: "My Own Gym", area: "", city: "", phone, email: "", password: PASSWORD, acceptTerms: true };
    expect((await new Client().post("/api/auth/signup", me)).error?.code).toBe("invited"); // the invitation is still open
    await sql()`update gymdost.auth_tokens set expires_at = now() - interval '1 minute' where staff_id = ${inv.staffId}`;
    const c = new Client();
    expect((await c.post("/api/auth/signup", me)).status).toBe(200);
    expect(await c.ok("GET", "/api/me")).toMatchObject({ user: { name: "Real Person" }, waiting: { gym: "My Own Gym", state: "waiting" } });
    // and the gym that typed it has no way in: a new invitation needs the person's own password
    const again = await other.owner.ok("POST", `/api/staff/${inv.staffId}/link`);
    expect((await openLink(again.url, "attacker 12345")).status).toBe(401);
  });
});

describe("limits on tries", () => {
  it("can't be passed by writing another address into the request", async () => {
    const real = anIp(), statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await new Client().call("POST", "/api/leads", { name: "Bot", gym: "Bot", phone: newPhone() }, via(real))).status);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses.slice(10)).toEqual([429, 429]);
  });
  it("don't let a stranger lock an owner out, and still stop guessing from many places", async () => {
    const g = await newGym("Locked Out Gym"), stranger = anIp();
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await signIn(g.phone, "wrong wrong 1", via(stranger))).status;
    expect(last).toBe(429);
    expect((await signIn(g.phone, PASSWORD, via(anIp()))).status).toBe(200);
    for (let i = 0; i < 41; i++) last = (await signIn(g.phone, "wrong wrong 1", via(anIp()))).status;
    expect(last).toBe(429);
  });
  it("count one person's reset emails together, however their number is written", async () => {
    const p = newPhone();
    const ways = [p, intl(p), `${p.slice(0, 4)} ${p.slice(4)}`, `0092${p.slice(1)}`, `${p.slice(0, 4)}-${p.slice(4)}`];
    const out: number[] = [];
    for (const identifier of ways) out.push((await new Client().post("/api/auth/forgot", { identifier })).status);
    expect(out).toEqual([200, 200, 200, 429, 429]);
  });
  it("cap how many invitations and pictures one gym can make", async () => {
    const g = await newGym("Busy Gym");
    const used = (key: string, count: number) => sql()`insert into gymdost.rate_limits values (${createHash("sha256").update(key).digest("hex")}, ${count}, now() + interval '10 minutes')`;
    await used(`invite:${g.gymId}`, 30); await used(`inbox-upload:${g.gymId}`, 200);
    expect((await g.owner.post("/api/staff", { name: "One More", phone: newPhone(), role: "trainer" })).status).toBe(429);
    expect((await g.owner.raw("POST", "/api/inbox", form(picture("jc-1.jpg")))).status).toBe(429);
  });
});

describe("requests made to hurt", () => {
  it("bodies are cut off at a sensible size, whatever the header says", async () => {
    /** Sends 9 MB in pieces on a connection of its own, without saying beforehand how much is coming. */
    const send = (path: string, cookie = "") => new Promise<number>((ok, no) => {
      const r = http.request(BASE() + path, { method: "POST", agent: false, headers: { "content-type": "application/json", origin: BASE(), cookie } }, (res) => { ok(res.statusCode!); r.destroy(); });
      r.on("error", no);
      r.write('{"identifier":"');
      for (let i = 0; i < 9; i++) r.write("x".repeat(1024 * 1024));
      r.end('"}');
    });
    expect(await send("/api/auth/login")).toBe(413);
    expect(await send("/api/leads")).toBe(413);
    expect(await send("/api/billing/webhook/test")).toBe(413);
    const g = await newGym("Big Body Gym");
    const cookie = [...g.owner.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    expect(await send("/api/members", cookie)).toBe(413);
    expect(await send("/api/import", cookie)).toBe(413);
  });
  it("a few slow senders don't stop the app for every gym", async () => {
    const g = await newGym("Slow Gym");
    const cookie = [...g.owner.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const open = Array.from({ length: 12 }, (_, i) => {
      const r = http.request(`${BASE()}${i % 2 ? "/api/members" : "/api/inbox"}`, { method: "POST", headers: { cookie, origin: BASE(), "content-type": i % 2 ? "application/json" : "multipart/form-data; boundary=x", "content-length": "5000" } });
      r.on("error", () => {});
      r.write(i % 2 ? '{"name":"' : "--x\r\n"); // and then nothing
      return r;
    });
    try {
      await new Promise((ok) => setTimeout(ok, 1500));
      const health = await fetch(`${BASE()}/api/health`, { signal: AbortSignal.timeout(5000) }).then((r) => r.status, (e) => (e as Error).name);
      expect(health).toBe(200);
    } finally { open.forEach((r) => r.destroy()); }
  });
});

describe("private details", () => {
  it("a trainer isn't told at the door list who is behind with the fee", async () => {
    await setClock("2026-12-22T08:00:00Z");
    const g = await newGym("Trainer Gym"), trainer = await g.staff("trainer"), desk = await g.staff("receptionist");
    const [t] = await sql()`select id from gymdost.staff where gym_id = ${g.gymId} and role = 'trainer'`;
    const late = await addMember(g, { name: "Late Client", due: "2026-12-01" });
    await sql()`update gymdost.members set trainer_id = ${t.id} where id = ${late}`;
    await desk.ok("POST", "/api/checkins", { memberId: late });
    const { items } = await trainer.ok("GET", "/api/checkins");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ result: "blocked", reason: null });
    expect((await desk.ok("GET", "/api/checkins")).items[0].reason).toMatch(/Fee overdue/);
  });
  it("the server log doesn't get a copy of the row when the database refuses it", async () => {
    const { toResponse } = await import("../src/server/http");
    const lines: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((...a) => { lines.push((require("node:util") as typeof import("node:util")).format(...a)); });
    const e = await sql()`insert into gymdost.users (name, phone, password_hash) values ('Private Person', 'not-a-number-555', 'scrypt$secret-hash')`.catch((x) => x);
    const r = toResponse(e);
    spy.mockRestore();
    expect(r.status).toBe(500);
    expect(lines.join("\n")).toContain("users_phone_check"); // enough to find the fault
    expect(lines.join("\n")).not.toMatch(/secret-hash|Private Person|555/);
    expect(await r.text()).not.toMatch(/secret-hash|Private Person|users/);
  });
});

describe("the front desk", () => {
  it("can't give a membership away through a free plan", async () => {
    const g = await newGym("Free Plan Gym"), desk = await g.staff("receptionist"), manager = await g.staff("manager");
    const free = await g.owner.ok("POST", "/api/plans", { name: "Family", price: 0, months: 12 });
    const friend = await addMember(g, { name: "A Friend", due: "2026-12-01" });
    expect((await desk.patch(`/api/members/${friend}`, { planId: free.id })).status).toBe(403);
    expect((await desk.post("/api/members", { name: "New Friend", planId: free.id })).status).toBe(403);
    // Nor in the database itself, if the app ever forgets to ask
    const [u] = await sql()`select user_id from gymdost.staff where gym_id = ${g.gymId} and role = 'receptionist'`;
    await expect(sql().begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true), set_config('app.user_id', ${u.user_id}, true), set_config('app.gym_id', ${g.gymId}, true)`;
      await tx`set local role gymdost_app`;
      await tx`update members set plan_id = ${free.id} where id = ${friend}`;
    })).rejects.toMatchObject({ code: "42501" });
    // Somebody the manager put on it can still be renewed at the desk.
    await manager.ok("PATCH", `/api/members/${friend}`, { planId: free.id });
    expect((await desk.ok("POST", "/api/payments", { memberId: friend, amount: 0, method: "cash" })).renewed).toBe(true);
  });
  it("can't pocket the difference by moving someone to a cheaper plan and back", async () => {
    const g = await newGym("Cheaper Plan Gym"), desk = await g.staff("receptionist"), manager = await g.staff("manager");
    const plan = (name: string, price: number, months: number) => g.owner.ok("POST", "/api/plans", { name, price, months });
    const [monthly, student, quarter] = [await plan("Full", 5000, 1), await plan("Student", 1000, 1), await plan("Three months", 12000, 3)];
    const id = await addMember(g, { name: "Pays Full", due: "2026-12-01" });
    await manager.ok("PATCH", `/api/members/${id}`, { planId: monthly.id });
    expect((await desk.patch(`/api/members/${id}`, { planId: student.id })).status).toBe(403);
    const [u] = await sql()`select user_id from gymdost.staff where gym_id = ${g.gymId} and role = 'receptionist'`;
    await expect(sql().begin(async (tx) => {
      await tx`select set_config('search_path', 'gymdost, pg_temp', true), set_config('app.user_id', ${u.user_id}, true), set_config('app.gym_id', ${g.gymId}, true)`;
      await tx`set local role gymdost_app`;
      await tx`update members set plan_id = ${student.id} where id = ${id}`;
    })).rejects.toMatchObject({ code: "42501" });
    // Ordinary changes at the desk still work: a longer plan, back to the monthly one, and anything the manager does.
    await desk.ok("PATCH", `/api/members/${id}`, { planId: quarter.id });
    await desk.ok("PATCH", `/api/members/${id}`, { planId: monthly.id });
    await manager.ok("PATCH", `/api/members/${id}`, { planId: student.id });
    await desk.ok("PATCH", `/api/members/${id}`, { planId: monthly.id });
  });
  it("gets a clear answer to odd input, never a server error", async () => {
    const g = await newGym("Odd Input Gym");
    const add = (name: string, phone: string | null = null) => g.owner.call("POST", "/api/members", { name, phone, planId: g.planId });
    expect((await add("Usman\u0000  \n Khan", "۰۳۰۰۵۵۵۱۲۳۴")).data).toMatchObject({ name: "Usman Khan", phone: "+923005551234" });
    expect((await add("\u200b\u200b\u200b")).status).toBe(422);
    expect((await new Client().call("POST", "/api/auth/login", { identifier: "x@example.com", password: "whatever 123" }, { origin: "null" })).status).toBe(403);
  });
});

/** Not a hole that was found: a sweep that keeps it that way. */
describe("another gym's records", () => {
  let a: TestGym, b: TestGym;
  it("can't be reached with their ids, on any route", async () => {
    a = await newGym("Sweep A"); b = await newGym("Sweep B");
    const member = await addMember(a, { name: "Hidden Member", phone: intl(newPhone()) });
    const pay = await a.owner.ok("POST", "/api/payments", { memberId: member, amount: 5000, method: "raast", ref: "SWEEP-12345" });
    const item = await (await a.owner.raw("POST", "/api/inbox", form(picture("jc-1.jpg")))).json();
    const [file] = await sql()`select file_id from gymdost.inbox_items where id = ${item.id}`;
    const inv = await a.owner.ok("POST", "/api/staff", { name: "Hidden Staff", phone: newPhone(), role: "trainer" });
    const dev = await a.owner.ok("POST", "/api/devices", { serial: `SWP${Date.now()}`, name: "Hidden Door" });
    const ask = await a.owner.ok("POST", "/api/approvals", { memberId: member, kind: "override", reason: "a good reason" });
    const [msg] = await sql()`insert into gymdost.messages (gym_id, member_id, template, phone, channel, status) values (${a.gymId}, ${member}, 'today', '+923000000000', 'click', 'todo') returning id`;
    const [bill] = await sql()`insert into gymdost.invoices (gym_id, number, plan, period_start, period_end, active_members, amount, due_date) values (${a.gymId}, ${`SW-${Date.now()}`}, 'standard', '2026-12-01', '2027-01-01', 1, 100, '2026-12-08') returning id`;
    const [imp] = await sql()`insert into gymdost.imports (gym_id, members, created_name) values (${a.gymId}, 1, 'x') returning id`;
    const [visit] = await sql()`insert into gymdost.support_access (gym_id, admin_user_id, admin_name, reason, expires_at) select ${a.gymId}, id, 'x', 'reason', now() + interval '1 hour' from gymdost.users where phone = ${intl(a.phone)} returning id`;
    const calls: [string, string, unknown?][] = [
      ["GET", `/api/members/${member}`], ["PATCH", `/api/members/${member}`, { name: "Hacked" }], ["POST", `/api/members/${member}/action`, { action: "extend", days: 5, reason: "hacked" }],
      ["GET", `/api/payments/${pay.paymentId}`], ["POST", `/api/payments/${pay.paymentId}/reverse`, { reason: "hacked" }], ["POST", "/api/payments", { memberId: member, amount: 1, method: "cash" }],
      ["GET", `/api/inbox/${item.id}`], ["PATCH", `/api/inbox/${item.id}`, { amount: 5 }], ["POST", `/api/inbox/${item.id}/reject`, { reason: "hacked" }], ["POST", `/api/inbox/${item.id}/reopen`],
      ["POST", `/api/inbox/${item.id}/confirm`, { memberId: member, amount: 5, method: "raast", txnId: "HACK12345" }], ["GET", `/api/files/${file.file_id}`],
      ["PATCH", `/api/staff/${inv.staffId}`, { role: "owner" }], ["POST", `/api/staff/${inv.staffId}/link`], ["PATCH", `/api/devices/${dev.id}`, { active: false }], ["POST", `/api/devices/${dev.id}/action`, { action: "newKey" }],
      ["POST", `/api/approvals/${ask.id}`, { decision: "approve" }], ["POST", "/api/approvals", { memberId: member, kind: "override", reason: "hacked" }], ["PATCH", `/api/plans/${a.planId}`, { price: 1 }],
      ["POST", `/api/messages/${msg.id}`, { action: "claim" }], ["POST", "/api/checkins", { memberId: member }], ["POST", `/api/import/${imp.id}/undo`],
      ["GET", `/api/billing/invoices/${bill.id}`], ["POST", `/api/billing/invoices/${bill.id}/submit`, { ref: "HACK12345", method: "raast" }], ["POST", `/api/billing/invoices/${bill.id}/pay`], ["POST", "/api/billing/test-payment", { invoiceId: bill.id }],
      ["POST", `/api/support-visits/${visit.id}/end`], ["POST", "/api/account/gym", { gymId: a.gymId }],
    ];
    for (const [m, p, body] of calls) {
      const r = await b.owner.raw(m, p, m === "GET" ? undefined : body ?? {});
      const text = await r.text();
      expect([400, 404, 409], `${m} ${p} → ${r.status} ${text}`).toContain(r.status);
      expect(text, `${m} ${p}`).not.toMatch(/Hidden|Sweep A|SWEEP/);
    }
    expect(await b.owner.ok("POST", "/api/messages/preview", { memberIds: [member] })).toEqual({ items: [], skipped: [] });
    expect(await b.owner.ok("POST", "/api/members", { name: "Mine", planId: a.planId }).catch((e: Error) => e.message)).toMatch(/bad_plan/);
    const [still] = await sql()`select name, due_date::text, (select count(*)::int from gymdost.payments where member_id = m.id and status = 'confirmed') as paid from gymdost.members m where id = ${member}`;
    expect(still).toMatchObject({ name: "Hidden Member", paid: 1 });
  });
  it("aren't given out by the database either, table by table", async () => {
    const [u] = await sql()`select id from gymdost.users where phone = ${intl(b.phone)}`;
    const tables = (await sql()`select c.relname as t from pg_class c join pg_namespace s on s.oid = c.relnamespace join pg_attribute x on x.attrelid = c.oid and x.attname = 'gym_id' where s.nspname = 'gymdost' and c.relkind in ('r','v')`).map((r) => r.t as string);
    expect(tables.length).toBeGreaterThan(20);
    for (const gym of [b.gymId, a.gymId]) await sql().begin(async (tx) => { // the second time claiming to be in the other gym
      await tx`select set_config('app.user_id', ${u.id}, true), set_config('app.gym_id', ${gym}, true)`;
      await tx`set local role gymdost_app`;
      for (const t of tables) {
        const seen = await tx.savepoint((sp) => sp`select count(*)::int as n from ${sp(`gymdost.${t}`)} where gym_id = ${a.gymId}`).then((r) => r[0].n, (e) => { if (e.code !== "42501") throw e; return 0; });
        expect(seen, `${t} as ${gym === a.gymId ? "A" : "B"}`).toBe(0);
      }
      expect((await tx`select count(*)::int as n from gymdost.gyms where id = ${a.gymId}`)[0].n).toBe(0);
      for (const call of ["users", "sessions", "auth_tokens", "rate_limits", "leads", "admin_log", "billing_events", "job_runs"])
        await expect(tx.savepoint((sp) => sp`select 1 from ${sp(`gymdost.${call}`)}`), call).rejects.toMatchObject({ code: "42501" });
      await expect(tx.savepoint((sp) => sp`select gymdost.next_number(${a.gymId}, 'receipt')`)).rejects.toMatchObject({ code: "42501" });
    });
  });
});
