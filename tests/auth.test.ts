import { beforeAll, describe, expect, it } from "vitest";
import { PRICING } from "../src/lib/pricing";
import { totpAt } from "../src/server/crypto";
import { Client, newGym, newPhone, PASSWORD, sql, type TestGym } from "./helpers/client";

describe("signing in", () => {
  let g: TestGym;
  beforeAll(async () => { g = await newGym("Auth Gym"); });

  it("signs up with a gym, an owner, a plan and the free days", async () => {
    const me = await g.owner.ok("GET", "/api/me");
    expect(me.role).toBe("owner");
    expect(me.gym.name).toBe("Auth Gym");
    expect(me.subscription.status).toBe("trialing");
    expect(Math.round((Date.parse(me.subscription.trialEndsAt) - Date.now()) / 86_400_000)).toBe(PRICING.trialDays);
  });
  it("refuses a second account on the same phone", async () => {
    const r = await new Client().post("/api/auth/signup", { name: "Copy Cat", gymName: "Copy", area: "", city: "", phone: g.phone, email: "", password: PASSWORD, acceptTerms: true });
    expect(r.status).toBe(409);
  });
  it("needs the terms and a decent password", async () => {
    const base = { name: "New Owner", gymName: "New", area: "", city: "", phone: newPhone(), email: "", password: PASSWORD };
    expect((await new Client().post("/api/auth/signup", { ...base, acceptTerms: false })).status).toBe(422);
    expect((await new Client().post("/api/auth/signup", { ...base, password: "12345678", acceptTerms: true })).error?.code).toBe("weak_password");
  });
  it("signs in with the phone in any usual form, and not with a wrong password", async () => {
    const c = new Client();
    expect((await c.post("/api/auth/login", { identifier: g.phone, password: "nope nope 1" })).status).toBe(401);
    expect((await c.post("/api/auth/login", { identifier: `+92 ${g.phone.slice(1)}`, password: PASSWORD })).status).toBe(200);
    expect((await c.get("/api/me")).status).toBe(200);
    await c.post("/api/auth/logout");
    expect((await c.get("/api/me")).status).toBe(401);
  });
  it("answers the same for an unknown account, and stops guessing after 8 tries", async () => {
    const phone = newPhone();
    const first = await new Client().post("/api/auth/login", { identifier: phone, password: "whatever 1" });
    expect(first.error?.code).toBe("bad_login");
    let last = first;
    for (let i = 0; i < 8; i++) last = await new Client().post("/api/auth/login", { identifier: phone, password: "whatever 1" });
    expect(last.status).toBe(429);
  });
  it("blocks writes that come from another website", async () => {
    const r = await g.owner.call("PATCH", "/api/gym", { name: "Hacked" }, { origin: "https://evil.example" });
    expect(r.status).toBe(403);
  });
  it("turns on 2-step login, asks for the code, uses each code once, and accepts a recovery code once", async () => {
    const m = await g.staff("manager", "Mfa Manager");
    const [{ phone }] = await sql()`select phone from gymdost.users where name = 'Mfa Manager'`;
    const { secret } = await m.ok("POST", "/api/account/totp", { password: PASSWORD });
    const step = () => Math.floor(Date.now() / 30_000);
    const { recoveryCodes } = await m.ok("PATCH", "/api/account/totp", { code: totpAt(secret, step()) });
    expect(recoveryCodes).toHaveLength(8);
    const c = new Client();
    expect((await c.ok("POST", "/api/auth/login", { identifier: phone, password: PASSWORD })).mfa).toBe(true);
    expect((await c.get("/api/me")).status).toBe(401); // password alone isn't enough
    expect((await c.post("/api/auth/totp", { code: totpAt(secret, step()) })).status).toBe(401); // already used
    await c.ok("POST", "/api/auth/totp", { code: totpAt(secret, step() + 1) });
    expect((await c.ok("GET", "/api/me")).role).toBe("manager");
    const d = new Client();
    await d.ok("POST", "/api/auth/login", { identifier: phone, password: PASSWORD });
    await d.ok("POST", "/api/auth/totp", { code: recoveryCodes[0] });
    const e = new Client();
    await e.ok("POST", "/api/auth/login", { identifier: phone, password: PASSWORD });
    expect((await e.post("/api/auth/totp", { code: recoveryCodes[0] })).status).toBe(401);
  });
});

describe("staff", () => {
  it("gives no access until the invitation is opened, and the link works once", async () => {
    const g = await newGym("Staff Gym");
    const inv = await g.owner.ok("POST", "/api/staff", { name: "Usman", phone: newPhone(), role: "receptionist" });
    const token = inv.url.split("/link/")[1];
    const [s] = await sql()`select active from gymdost.staff where id = ${inv.staffId}`;
    expect(s.active).toBe(false);
    const c = new Client();
    expect((await c.ok("GET", `/api/auth/link?token=${token}`)).gym).toBe("Staff Gym");
    await c.ok("POST", "/api/auth/link", { token, password: PASSWORD });
    expect((await c.ok("GET", "/api/me")).role).toBe("receptionist");
    expect((await new Client().post("/api/auth/link", { token, password: PASSWORD })).status).toBe(410);
    // switched off = signed out of this gym straight away
    await g.owner.ok("PATCH", `/api/staff/${inv.staffId}`, { active: false });
    expect((await c.ok("GET", "/api/me")).role).toBeNull();
    expect((await c.get("/api/staff")).status).toBe(403);
  });
  it("keeps staff management and gym settings to the owner, and one owner in every gym", async () => {
    const g = await newGym("Roles Gym");
    for (const role of ["manager", "receptionist", "trainer"] as const) {
      const c = await g.staff(role);
      expect((await c.post("/api/staff", { name: "X Y", phone: newPhone(), role: "owner" })).status).toBe(403);
      expect((await c.patch("/api/gym", { raastId: "0300-0000000" })).status).toBe(403);
    }
    const [me] = (await g.owner.ok("GET", "/api/staff")).filter((s: any) => s.role === "owner");
    expect((await g.owner.patch(`/api/staff/${me.id}`, { role: "trainer" })).error?.code).toBe("last_owner");
  });
  it("an owner can't take over the account of someone who also works elsewhere", async () => {
    const a = await newGym("Gym A"), b = await newGym("Gym B");
    const inv = await a.owner.ok("POST", "/api/staff", { name: "Owner B", phone: b.phone, role: "trainer" });
    const token = inv.url.split("/link/")[1];
    expect((await new Client().post("/api/auth/link", { token, password: "a new password 9" })).status).toBe(401); // needs B's own password
    await new Client().ok("POST", "/api/auth/link", { token: (await a.owner.ok("POST", `/api/staff/${inv.staffId}/link`)).url.split("/link/")[1], password: PASSWORD });
    expect((await a.owner.post(`/api/staff/${inv.staffId}/link`)).status).toBe(403);
  });
});
