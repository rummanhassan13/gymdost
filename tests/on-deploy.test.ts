import { afterAll, describe, expect, it } from "vitest";
import { checkLive } from "../scripts/check-live";
import { deleteGym } from "../scripts/delete-gym";
import { clockInDatabase, onDeploy, readTokens } from "../scripts/on-deploy";
import { Client, sql } from "./helpers/client";

const keep = { ...process.env }, OWNER = "made-up-owner-link-token-01", DESK = "made-up-desk-link-token-0001";

describe("the step before the live site is built", () => {
  const said: string[] = [], run = () => onDeploy((s) => { said.push(s); });
  afterAll(async () => { await deleteGym(keep.DATABASE_URL!, "iron-republic-demo", "iron-republic-demo"); for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); });

  it("does nothing for previews and other builds", async () => {
    for (const v of [undefined, "preview"]) {
      if (v) process.env.VERCEL_ENV = v; else delete process.env.VERCEL_ENV;
      process.env.DEMO_LINKS = "bad"; await run();
    }
    expect(said).toEqual(Array(2).fill("Not the live site, or no database yet: nothing to set up."));
  });
  it("refuses weak link texts", () => { for (const bad of ["a,b", OWNER, `${OWNER},${OWNER}`, `${OWNER},x y`]) expect(() => readTokens(bad)).toThrow(/DEMO_LINKS/); });

  it("makes the demo gym once, and its links open it for the owner and the front desk", async () => {
    Object.assign(process.env, { VERCEL_ENV: "production", DEMO_LINKS: `${OWNER}, ${DESK}`, DEMO_FRESH: "1" });
    await run();
    const [{ id }] = await sql()`select id from gyms where slug = 'iron-republic-demo'`;
    delete process.env.DEMO_FRESH; await run();
    expect((await sql()`select id from gyms where slug = 'iron-republic-demo'`)[0].id).toBe(id); // a second deployment leaves it alone
    expect(said.join("\n")).not.toMatch(new RegExp(`${OWNER}|${DESK}|demo-[\\w-]{8}`));
    for (const [token, role, email] of [[OWNER, "owner", "owner@example.com"], [DESK, "receptionist", "desk@example.com"]]) {
      const c = new Client(role);
      await c.ok("POST", "/api/auth/link", { token, password: "a made-up password 1" });
      await new Client(role).ok("POST", "/api/auth/login", { identifier: email, password: "a made-up password 1" });
      expect((await c.ok("GET", "/api/me")).role).toBe(role);
      expect((await new Client().post("/api/auth/link", { token, password: "another password 2" })).status).toBeGreaterThanOrEqual(400); // once only
    }
    await run(); // a used link stays used
    expect((await new Client().post("/api/auth/link", { token: OWNER, password: "another password 2" })).status).toBeGreaterThanOrEqual(400);
  }, 180_000);

  it("checks the running site and leaves nothing of its own behind but the payment", async () => {
    const lines: string[] = [], count = () => sql()`select (select count(*)::int from gyms) as gyms, (select count(*)::int from sessions) as sessions, (select count(*)::int from users) as users`;
    const [before] = await count();
    await checkLive(process.env.DATABASE_URL!, process.env.APP_URL!, (s) => { lines.push(s); });
    expect(lines).toContain("A stored receipt picture opens.");
    expect(lines.at(-1)).toBe("Live check passed.");
    expect((await count())[0]).toEqual(before);
  }, 60_000);
});

/* Supabase's extensions aren't on this machine, so their functions are stand-ins that only write down what they were asked. */
describe("the clock inside Supabase, against stand-ins", () => {
  it("won't put a doubtful address in the schedule", async () => {
    for (const bad of ["http://x.pk", "https://x.pk/", "https://x.pk'); drop table a; --"]) await expect(clockInDatabase(process.env.DATABASE_URL!, bad, "s")).rejects.toThrow(/APP_URL/);
  });
});
