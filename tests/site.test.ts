import { describe, expect, it } from "vitest";
import { deleteGym } from "../scripts/delete-gym";
import { PRICE_TEXT, PRICING } from "../src/lib/pricing";
import { BASE, newGym, sql } from "./helpers/client";

const page = async (path: string, headers: Record<string, string> = {}) => {
  const r = await fetch(BASE() + path, { headers });
  const html = await r.text();
  return { status: r.status, headers: r.headers, html, text: html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;|&apos;/g, "'").replace(/\s+/g, " ") };
};
const PAGES = ["/", "/pricing", "/security", "/privacy", "/terms"];

describe("the website", () => {
  it("opens every page and makes no claim the product can't keep", async () => {
    for (const p of PAGES) {
      const r = await page(p);
      expect(r.status, p).toBe(200);
      for (const bad of [/Meta charges/i, /SOC 2/i, /ISO 27001/i, /open the (live )?demo/i, /messages? (are|is) sent automatically/i, /backed up/i, /backup is made every night/i, /12 months/i, /demo (build|form)/i]) expect(r.text, `${p} ${bad}`).not.toMatch(bad);
    }
  });
  it("says Nafaro, never the old name", async () => {
    for (const p of [...PAGES, "/login", "/signup", "/forgot"]) {
      const { html, text } = await page(p);
      expect(html.match(/<title>(.*?)<\/title>/)?.[1], p).toMatch(/Nafaro/);
      expect(html, p).toMatch(/aria-label="Nafaro"/);
      expect(text, p).not.toMatch(/gymdost/i);
    }
  });
  it("leads to sign-up and sign-in", async () => {
    for (const p of PAGES) {
      const { html } = await page(p);
      expect(html).toContain('href="/signup"'); expect(html).toContain('href="/login"');
      expect(html).toContain('href="/privacy"'); expect(html).toContain('href="/terms"');
      expect(html).not.toContain('href="/app"');
    }
  });
  it("shows the same prices on the pricing page and in the terms", async () => {
    const terms = (await page("/terms")).text, pricing = (await page("/pricing")).text;
    expect(terms).toContain(PRICE_TEXT.starter); expect(terms).toContain(PRICE_TEXT.standard);
    expect(pricing).toContain(`PKR ${PRICING.starter.monthly.toLocaleString("en-PK")}`);
  });
  it("marks the privacy policy and terms as drafts", async () => {
    for (const p of ["/privacy", "/terms"]) expect((await page(p)).text).toContain("Draft, to be reviewed by a lawyer.");
  });
});

describe("security headers", () => {
  it("are on pages and the API", async () => {
    for (const p of [...PAGES, "/login", "/api/health", "/api/me"]) {
      const { headers: h } = await page(p);
      expect(h.get("content-security-policy"), p).toContain("frame-ancestors 'none'");
      expect(h.get("x-content-type-options"), p).toBe("nosniff");
      expect(h.get("permissions-policy"), p).toContain("camera=(self)");
      expect(h.get("referrer-policy"), p).toBe("strict-origin-when-cross-origin");
      expect(h.get("x-powered-by"), p).toBeNull();
    }
  });
  it("ask for https only over https, and stay off the door machines' addresses", async () => {
    expect((await page("/")).headers.get("strict-transport-security")).toBeNull();
    expect((await page("/", { "x-forwarded-proto": "https" })).headers.get("strict-transport-security")).toBe("max-age=31536000");
    for (const p of ["/iclock/cdata?SN=TEST0001", "/d/1234567890/iclock/getrequest?SN=TEST0001"]) {
      const { headers: h } = await page(p, { "x-forwarded-proto": "https" });
      expect(h.get("content-security-policy"), p).toBeNull(); expect(h.get("strict-transport-security"), p).toBeNull();
    }
  });
  it("don't pass secret links on to other sites", async () => {
    expect((await page("/link/abc")).headers.get("referrer-policy")).toBe("no-referrer");
    expect((await page("/p/abc")).headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("allow everything the pages themselves load", async () => {
    // Every script, style and font a page asks for must come from our own address, which is all the policy allows.
    for (const p of [...PAGES, "/login", "/signup"]) {
      const { html } = await page(p);
      for (const [, url] of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) expect(url.startsWith("/") && !url.startsWith("//"), `${p} loads ${url}`).toBe(true);
    }
  });
});

describe("deleting a gym at its owner's request", () => {
  it("needs the name twice, takes everything, and leaves other gyms and shared accounts alone", async () => {
    const g = await newGym("Deleted Gym"), other = await newGym("Kept Gym");
    const inv = await g.owner.ok("POST", "/api/staff", { name: "Works in both", phone: other.phone, role: "trainer" });
    await g.staff("manager");
    await sql().begin(async (tx) => {
      await tx`set local search_path = gymdost, pg_temp`;
      const [m] = await tx`insert into members (gym_id, code, name, plan_id, join_date, due_date, anchor_day) values (${g.gymId}, 1001, 'Gone', ${g.planId}, '2026-01-01', '2026-01-01', 1) returning id`;
      await tx`insert into payments (gym_id, receipt_no, member_id, plan_name, price, amount, method, paid_at, recorded_name, source, cycles, prev_due, prev_anchor, period_from, period_to, credit_before, credit_after)
        values (${g.gymId}, 1, ${m.id}, 'Monthly', 5000, 5000, 'cash', now(), 'x', 'desk', 1, '2026-01-01', 1, '2026-01-01', '2026-02-01', 0, 0)`;
    });
    await sql()`insert into gymdost.invoices (gym_id, number, plan, period_start, period_end, active_members, amount, due_date) values (${g.gymId}, ${"X-" + g.slug}, 'starter', '2026-01-01', '2026-02-01', 1, 2500, '2026-01-08')`;
    const url = process.env.DATABASE_URL!;
    expect(await deleteGym(url, g.slug)).toMatchObject({ deleted: false, members: 1, payments: 1 });
    await expect(deleteGym(url, g.slug, "something-else")).rejects.toThrow(/Nothing was deleted/);
    const r = await deleteGym(url, g.slug, g.slug);
    expect(r).toMatchObject({ deleted: true, accounts: 2 });
    expect(r.invoices).toHaveLength(1);
    expect((await g.owner.get("/api/me")).status).toBe(401);
    expect((await other.owner.ok("GET", "/api/me")).role).toBe("owner");
    for (const t of ["members", "payments", "staff", "invoices", "audit"]) expect((await sql()`select 1 from gymdost.${sql()(t)} where gym_id = ${g.gymId}`).length, t).toBe(0);
    // the protection is back on afterwards
    const [{ tgenabled }] = await sql()`select tgenabled from pg_trigger where tgname = 'payments_guard'`;
    expect(tgenabled).toBe("O");
    void inv;
  });
});
