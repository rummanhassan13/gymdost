import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deleteGym } from "../scripts/delete-gym";
import { COMPANY } from "../src/lib/company";
import { FAQ } from "../src/lib/faq";
import { FILM } from "../src/lib/film";
import { PLANS, PRICE_TEXT, PRICING } from "../src/lib/pricing";
import { SOCIAL } from "../src/lib/social";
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
  it("leads to the demo form and to sign-in, not to signing up alone", async () => {
    for (const p of PAGES) {
      const { html } = await page(p);
      expect(html).toContain('href="/#demo"'); expect(html).toContain('href="/login"'); expect(html, p).not.toContain('href="/signup"'); expect(html, p).not.toContain("#visit");
      expect(html).toContain('href="/privacy"'); expect(html).toContain('href="/terms"');
      expect(html).not.toContain('href="/app"');
    }
  });
  it("shows the same prices on the pricing page and in the terms", async () => {
    const terms = (await page("/terms")).text, pricing = (await page("/pricing")).text;
    for (const p of PLANS) { expect(terms).toContain(PRICE_TEXT[p]); expect(pricing).toContain(`PKR ${PRICING[p].monthly.toLocaleString("en-PK")}`); }
    expect(pricing).toContain(PRICE_TEXT.machine); expect(pricing).toContain("no setup fee"); expect(pricing).not.toMatch(/install (?:and set up )?a fingerprint/);
  });
  it("says who made it, with a link that opens beside the site", async () => {
    for (const p of PAGES) {
      const { html, text } = await page(p);
      expect(text, p).toMatch(/in Lahore by\s+Rumman Hassan\s*, an\s+AI-enabled product developer/); expect(html, p).toContain('<a href="https://rummanhassan.dev" target="_blank" rel="noopener"'); expect(text, p).not.toMatch(/nexify|product studio/i);
    }
  });
  it("shows finished policies: no notes, no blanks, and nothing left hanging where a detail is missing", async () => {
    for (const p of [...PAGES, "/get-app"]) {
      const { text } = await page(p);
      for (const bad of [/\[[A-Za-z][^\][]{3,}\]/, /lawyer|\bdraft/i, /undefined|\bnull\b/]) expect(text, `${p} ${bad}`).not.toMatch(bad);
    }
    for (const p of ["/privacy", "/terms"]) { const { text } = await page(p); expect(text).toContain(`Takes effect: ${COMPANY.policyDate}`); expect(text).toContain("Contact: Rumman Hassan. Email info@nafaro.app."); expect(text).not.toMatch(/,\s*[.,]|\.\.|\(\s*\)|: \.|phone\s*\./i); }
  });
});

describe("search engines and AI assistants", () => {
  // The public pages carry the address the site was built with: the test address with "next dev", nafaro.app in a finished build
  let SITE = "";
  beforeAll(async () => { SITE = (await page("/")).html.match(/<link rel="canonical" href="([^"]+)"/)![1].replace(/\/$/, ""); expect([BASE(), "https://nafaro.app"]).toContain(SITE); });
  const decode = (s = "") => s.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const meta = (html: string, name: string) => decode(html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1]);
  const jsonLd = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  it("get a title, a description, one address and a picture for every page", async () => {
    const seen = new Set<string>();
    for (const p of PAGES) {
      const { html } = await page(p), title = decode(html.match(/<title>(.*?)<\/title>/)?.[1]), about = meta(html, "description"), url = SITE + (p === "/" ? "" : p);
      expect(title.length, title).toBeLessThanOrEqual(60); expect(title).toMatch(/Nafaro/);
      expect(about.length, about).toBeGreaterThanOrEqual(120); expect(about.length, about).toBeLessThanOrEqual(155);
      seen.add(title).add(about);
      expect(html.match(/<link rel="canonical" href="([^"]*)"/)?.[1], p).toBe(url);
      expect(meta(html, "robots"), p).toBe("");
      expect(meta(html, "og:url"), p).toBe(url); expect(meta(html, "og:title"), p).toBe(title); expect(meta(html, "og:locale"), p).toBe("en_PK");
      expect(meta(html, "twitter:card"), p).toBe("summary_large_image"); expect(meta(html, "twitter:site"), p).toBe("@nafarotech");
      const share = meta(html, "og:image");
      expect(share.startsWith(SITE), share).toBe(true); expect(meta(html, "og:image:alt"), p).toMatch(/^Nafaro\./);
      expect([meta(html, "og:image:width"), meta(html, "og:image:height")], p).toEqual(["1200", "630"]);
      const r = await fetch(share.replace(SITE, BASE())), bytes = (await r.arrayBuffer()).byteLength;
      expect(r.headers.get("content-type"), share).toBe("image/jpeg"); expect(bytes, share).toBeLessThan(120_000);
    }
    expect(seen.size).toBe(PAGES.length * 2);
  });
  it("find one main heading on every page, and words for every picture", async () => {
    for (const p of [...PAGES, "/login", "/signup", "/forgot"]) {
      const { html } = await page(p), shown = html.replace(/<script[\s\S]*?<\/script>/g, "");
      expect(shown.match(/<h1[\s>]/g), p).toHaveLength(1);
      for (const [img] of shown.matchAll(/<img [^>]*>/g)) expect(img, p).toMatch(/ alt="/);
    }
  });
  it("are kept away from everything that isn't the public website", async () => {
    for (const p of ["/login", "/signup", "/forgot", "/link/abc", "/no-gym", "/c/none"]) expect(meta((await page(p)).html, "robots"), p).toMatch(/noindex/);
    const { text: robots } = await fetch(`${BASE()}/robots.txt`).then(async (r) => ({ text: await r.text() }));
    for (const x of ["User-Agent: *", "User-Agent: OAI-SearchBot", "User-Agent: ClaudeBot", "User-Agent: PerplexityBot", "Disallow: /app/", "Disallow: /admin", "Disallow: /api/", "Disallow: /p/", "Disallow: /link/", "Disallow: /c/", "Disallow: /d/", "Disallow: /iclock", `Sitemap: ${SITE}/sitemap.xml`]) expect(robots.split("\n"), x).toContain(x);
    const closed = [...robots.matchAll(/Disallow: (.*)/g)].map((m) => m[1]);
    for (const p of [...PAGES, "/apple-icon.png", "/llms.txt", "/_next/static/x.js"]) expect(closed.some((c) => (c.endsWith("$") ? p === c.slice(0, -1) : p.startsWith(c))), p).toBe(false);
    const sitemap = await fetch(`${BASE()}/sitemap.xml`).then((r) => r.text());
    expect([...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1])).toEqual(PAGES.map((p) => SITE + (p === "/" ? "" : p)));
    for (const [, d] of sitemap.matchAll(/<lastmod>(.*?)<\/lastmod>/g)) expect(new Date(d).getTime()).toBeGreaterThan(Date.parse("2026-12-01"));
  });
  it("read facts that are on the page, and nothing made up", async () => {
    for (const p of PAGES) {
      const { html, text } = await page(p), found = jsonLd(html);
      expect(found, p).toHaveLength(1); expect(found[0], p).not.toContain("<");
      const graph: any[] = JSON.parse(found[0])["@graph"], one = (t: string) => graph.find((x) => x["@type"] === t);
      expect(found[0], p).not.toMatch(/"(aggregateRating|review|offers|price)|PKR|undefined|\[(registered|contact|company|name)/i);
      expect(one("Organization")).toMatchObject({ name: "Nafaro", email: "info@nafaro.app", sameAs: SOCIAL.map((x) => x.url) });
      expect((await fetch(one("Organization").logo.url.replace(SITE, BASE()))).status).toBe(200);
      if (p !== "/") { expect(one("BreadcrumbList").itemListElement.map((x: any) => x.item)).toEqual([SITE, SITE + p]); continue; }
      expect(one("SoftwareApplication")).toMatchObject({ applicationCategory: "BusinessApplication", operatingSystem: "Web" });
      for (const q of one("FAQPage").mainEntity) { expect(text).toContain(q.name); expect(text).toContain(q.acceptedAnswer.text); }
      const film = one("VideoObject");
      expect(film).toMatchObject({ duration: "PT32S", transcript: FILM.says }); expect(film.uploadDate).toMatch(/^2026-12-28T/);
      for (const u of [film.contentUrl, film.thumbnailUrl]) expect((await fetch(u.replace(SITE, BASE()), { method: "HEAD" })).status, u).toBe(200);
    }
  });
  it("get the same facts in llms.txt, with the prices", async () => {
    const r = await fetch(`${BASE()}/llms.txt`), t = await r.text();
    expect(r.headers.get("content-type")).toContain("text/plain");
    expect(t).toMatch(/^# Nafaro\n\n> /); expect(t).toContain(PRICE_TEXT.starter); expect(t).not.toMatch(/draft/i); expect(t).toContain("info@nafaro.app");
    for (const f of FAQ) expect(t).toContain(f.a);
    for (const p of PAGES.slice(1)) expect(t).toContain(`(${SITE}${p})`);
    expect(t).not.toMatch(/undefined|\[object|\[(registered|contact|name)/);
  });
  it("read the words really said in the film", () => {
    const words = readFileSync("public/film/nafaro-film.en.vtt", "utf8").split("\n").filter((l) => l && l !== "WEBVTT" && !l.includes("-->")).join(" ");
    expect(FILM.says).toBe(words);
  });
});

describe("security headers", () => {
  it("are on pages and the API", async () => {
    for (const p of [...PAGES, "/login", "/api/health", "/api/me"]) {
      const { headers: h } = await page(p);
      expect(h.get("content-security-policy"), p).toContain("frame-ancestors 'none'");
      expect(h.get("x-content-type-options"), p).toBe("nosniff");
      expect(h.get("permissions-policy"), p).toContain("camera=(self)");
      expect(h.get("referrer-policy"), p).toBe("strict-origin");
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
      // (The canonical address only names the page; nothing is loaded from it.)
      for (const [, url] of html.replace(/<link rel="canonical"[^>]*>/, "").matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)) expect(url.startsWith("/") && !url.startsWith("//"), `${p} loads ${url}`).toBe(true);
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
