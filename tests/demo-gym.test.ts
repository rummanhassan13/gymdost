import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { Client, sql } from "./helpers/client";

describe("the demo gym", () => {
  const make = (...more: string[]) => execFileSync("npm", ["run", "-s", "demo-gym", "--", "--email", "demo@example.com", ...more], { env: process.env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  it("is made once, replaced only when asked, and every figure adds up", async () => {
    make();
    expect(() => make()).toThrow(/--fresh/);
    const password = make("--fresh").match(/demo-[\w-]{8}/)![0];
    const c = new Client("demo owner");
    await c.ok("POST", "/api/auth/login", { identifier: "demo@example.com", password });
    const members = await c.ok<any[]>("GET", "/api/members");
    expect(members.length).toBeGreaterThan(100);
    expect(new Set(members.map((m) => m.status))).toEqual(new Set(["active", "due_soon", "due_today", "overdue", "frozen", "lapsed"]));
    expect(members.every((m) => m.phone.startsWith("+92390"))).toBe(true); // nobody's real number
    const [{ total }] = await sql()`select sum(amount)::int as total from payments p join gyms g on g.id = p.gym_id
      where g.slug = 'iron-republic-demo' and p.status = 'confirmed' and date_trunc('month', p.paid_at at time zone g.timezone) = date_trunc('month', now() at time zone g.timezone)`;
    expect((await c.ok("GET", "/api/dashboard")).money.collected).toBe(total ?? 0);
    const { items } = await c.ok("GET", "/api/messages?view=history");
    expect(items.length).toBeGreaterThan(10);
    expect(items.filter((m: any) => m.status === "opened" && !m.actedName)).toEqual([]); // everything done by staff says who
    expect((await c.ok("GET", "/api/me")).pendingInbox).toBe(3);
  });
});
