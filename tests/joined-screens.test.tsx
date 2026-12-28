// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render } from "@testing-library/react";
import { mutate, SWRConfig } from "swr";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { makeAdmin } from "../scripts/make-admin";
import AdminGym from "../src/app/admin/gyms/[id]/page";
import AdminHealth from "../src/app/admin/health/page";
import AdminInvoices from "../src/app/admin/invoices/page";
import AdminLeads from "../src/app/admin/leads/page";
import AdminGyms from "../src/app/admin/page";
import Account from "../src/app/app/account/page";
import Approvals from "../src/app/app/approvals/page";
import Attendance from "../src/app/app/attendance/page";
import InvoicePage from "../src/app/app/billing/invoice/[id]/page";
import Billing from "../src/app/app/billing/page";
import Import from "../src/app/app/import/page";
import Inbox from "../src/app/app/inbox/page";
import More from "../src/app/app/more/page";
import Members from "../src/app/app/members/page";
import Today from "../src/app/app/page";
import Receipt from "../src/app/app/payments/[id]/page";
import Payments from "../src/app/app/payments/page";
import Renewals from "../src/app/app/renewals/page";
import Settings from "../src/app/app/settings/page";
import WhatsApp from "../src/app/app/whatsapp/page";
import { AdminShell } from "../src/components/AdminShell";
import { AppShell } from "../src/components/AppShell";
import { SessionProvider } from "../src/components/session";
import type { Me } from "../src/lib/types";
import { totpAt } from "../src/server/crypto";
import { BASE, Client, newGym, PASSWORD, sql, type TestGym } from "./helpers/client";

/** The real screens on the real API: nothing is made up here but the browser. Each part's own tests answer the screens by hand, so they can't see a screen and a route drifting apart. */
const nav = vi.hoisted(() => ({ path: "/app", id: "", phone: false }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useParams: () => ({ id: nav.id }), useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => {} }), redirect: () => null }));
vi.mock("next/link", () => ({ default: ({ href, children, ...p }: any) => <a href={href} {...p}>{children}</a> }));

const PAGES = { "/app": Today, "/app/members": Members, "/app/renewals": Renewals, "/app/inbox": Inbox, "/app/payments": Payments, "/app/approvals": Approvals, "/app/attendance": Attendance, "/app/whatsapp": WhatsApp, "/app/import": Import, "/app/settings": Settings, "/app/billing": Billing, "/app/account": Account } as const;
type Path = keyof typeof PAGES;

const realFetch = globalThis.fetch;
let who: Client, open = 0, failed: string[] = [], errors: string[] = [];
beforeEach(() => {
  failed = []; errors = []; open = 0;
  vi.stubGlobal("fetch", async (path: string, init: RequestInit = {}) => {
    if (!path.startsWith("/")) return realFetch(path, init);
    open++;
    try {
      const r = await realFetch(BASE() + path, { ...init, headers: { ...(init.headers as object), origin: BASE(), cookie: [...who.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });
      if (!r.ok) failed.push(`${init.method ?? "GET"} ${path} ${r.status}`);
      return r;
    } finally { open--; }
  });
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: nav.phone && q.includes("1023"), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(console, "error").mockImplementation((...a) => { errors.push(a.map(String).join(" ").slice(0, 300)); });
});
afterEach(async () => { cleanup(); await mutate(() => true, undefined, { revalidate: false }); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Opens a page the way that person would, waits until it has everything, and says what is on it. */
async function visit(c: Client, path: string, Page: () => React.ReactNode, Shell: (p: { children: React.ReactNode }) => React.ReactNode = AppShell) {
  await mutate(() => true, undefined, { revalidate: false }); // a new person starts with a fresh page
  who = c; nav.path = path; history.replaceState(null, "", path); failed = []; errors = [];
  const me = await c.ok<Me>("GET", "/api/me");
  render(<SWRConfig value={{ dedupingInterval: 0 }}><SessionProvider initial={me}><Shell><Page /></Shell></SessionProvider></SWRConfig>);
  for (let quiet = 0, i = 0; quiet < 3 && i < 400; i++) { await act(() => new Promise((ok) => setTimeout(ok, 10))); quiet = open ? 0 : quiet + 1; }
  const main = document.querySelector("main")!, menu = [...document.querySelectorAll(nav.phone ? "nav a, main a" : "aside nav a")].map((a) => a.getAttribute("href")!.replace(/\?.*/, ""));
  const said = main.textContent!, usable = [...main.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")].map((b) => b.textContent!.trim() || b.getAttribute("aria-label") || "?");
  const seen = { said, menu, usable, failed: [...failed], errors: [...errors], links: [...main.querySelectorAll("a")].map((a) => a.getAttribute("href")!), notice: document.querySelector("[role=status]")?.textContent?.trim() ?? "" };
  cleanup();
  return seen;
}

let fresh: TestGym, busy: TestGym, admin: Client, paymentId: string, invoiceId: string;
const staff: Record<string, Client> = {};
beforeAll(async () => {
  fresh = await newGym("Opened Today Gym"); busy = await newGym("Busy Gym");
  for (const r of ["manager", "receptionist", "trainer"] as const) staff[r] = await busy.staff(r);
  await busy.owner.ok("PATCH", "/api/gym", { raastId: "03000000000" });
  const today = (await busy.owner.ok<Me>("GET", "/api/me")).today;
  const add = (name: string, phone: string, dueDate: string) => busy.owner.ok("POST", "/api/members", { name, phone, planId: busy.planId, dueDate, joinDate: "2025-01-01", optIn: true });
  const [a, b] = [await add("Pays Today", "03000003001", today), await add("Is Late", "03000003002", "2025-12-01"), await add("Paid Ahead", "03000003003", "2030-01-01")];
  paymentId = (await staff.receptionist.ok("POST", "/api/payments", { memberId: a.id, amount: 5000, method: "cash" })).paymentId;
  await staff.receptionist.ok("POST", "/api/approvals", { memberId: b.id, kind: "override", payload: {}, reason: "Pays tomorrow" });
  await sql()`insert into gymdost.inbox_items (gym_id, via, read_status, amount, member_id) values (${busy.gymId}, 'desk', 'failed', 5000, ${b.id})`;
  await busy.owner.ok("POST", "/api/devices", { serial: `JS${Date.now()}`, name: "Main door" });
  [{ id: invoiceId }] = await sql()`insert into gymdost.invoices (gym_id, number, plan, period_start, period_end, active_members, amount, issued_at, due_date) values (${busy.gymId}, ${`T-${Date.now()}`}, 'standard', ${today}, ${today}::date + 30, 3, 2500, now(), ${today}::date + 7) returning id`;
  const { link } = await makeAdmin(process.env.DATABASE_URL!, { who: `look${Date.now()}@example.com`, name: "Looker", appUrl: BASE() });
  admin = new Client("support");
  await admin.ok("POST", "/api/auth/link", { token: link!.split("/link/")[1], password: PASSWORD });
  const { secret } = await admin.ok("POST", "/api/account/totp", { password: PASSWORD });
  await admin.ok("PATCH", "/api/account/totp", { code: totpAt(secret, Math.floor(Date.now() / 30_000)) });
  await admin.ok("POST", `/api/admin/gyms/${busy.gymId}/visit`, { reason: "Asked for help" });
});

const BROKEN = /Loading…|NaN|undefined|Invalid Date|\[object|couldn't be loaded|Something went wrong|can't do this/;
/** Buttons that change something. They must be off while a gym's plan has ended and during a support visit. */
const CHANGES = /^(Record payment|Add|Approve|Reject|Save|Send(?! or save)|Skip|Start sending|Reverse|Invite|Manage|Change (?!password)|Make a new code|Confirm|Choose file|Settings for|Pay\b|Cancel my plan)/;
async function tour(name: string, c: Client, menu: Path[], o: { stopped?: boolean; ownPlan?: boolean } = {}) {
  if (nav.phone) { // the bar at the bottom and More, together, are the menu
    const more = await visit(c, "/app/more", More), at = `${name}'s menu on a phone`;
    expect(more.errors, at).toEqual([]); expect(more.failed, at).toEqual([]);
    expect([...new Set(more.menu)].filter((l) => l.startsWith("/app") && l !== "/app/more" && l !== "/get-app").sort(), at).toEqual([...menu].sort());
  }
  for (const [path, Page] of Object.entries(PAGES) as [Path, () => React.ReactNode][]) {
    const s = await visit(c, path, Page), at = `${name} on ${path}`;
    expect(s.errors, at).toEqual([]);
    expect(s.said.length, at).toBeGreaterThan(20);
    expect(s.said, at).not.toMatch(menu.includes(path) ? BROKEN : /Loading…|NaN|undefined|Invalid Date|\[object/);
    if (menu.includes(path)) expect(s.failed, at).toEqual([]);
    if (!nav.phone) expect(s.menu.sort(), at).toEqual([...menu].sort());
    for (const l of s.links) expect(leadsSomewhere(l), `${at}: ${l}`).toBe(true);
    if (o.stopped) expect(s.usable.filter((b) => CHANGES.test(b) && !(o.ownPlan && path === "/app/billing")), at).toEqual([]);
  }
}

/* ---------- links ---------- */
const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
const routes = files("src/app").filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f)).map((f) => new RegExp(`^/?${f.slice("src/app".length).replace(/\/(page\.tsx|route\.ts)$/, "").replace(/\/\([^)]*\)/g, "").replace(/\/\[\.\.\.[^\]]*\]/g, "/.+").replace(/\/\[[^\]]*\]/g, "/[^/]+")}$`));
const homeIds = [...files("src/app").filter((f) => f === "src/app/page.tsx"), ...files("src/components")].flatMap((f) => [...readFileSync(f, "utf8").matchAll(/ id="(\w+)"/g)].map((m) => m[1]));
function leadsSomewhere(href: string) {
  if (/^(https:|mailto:|tel:|blob:|data:)/.test(href)) return true;
  const [path, hash] = href.split("#");
  if (hash && !homeIds.includes(hash)) return false;
  const clean = path.replace(/\?.*/, "");
  return clean === "" || routes.some((r) => r.test(clean)) || existsSync(`public${clean}`);
}
it("every address written in the screens is a page or a route", () => {
  const found = [...files("src/app"), ...files("src/components"), ...files("src/lib"), ...files("src/server")].filter((f) => /\.tsx?$/.test(f)).flatMap((f) => {
    const t = readFileSync(f, "utf8").replace(/\$\{(?:[^{}`]|`[^`]*`|\{[^{}]*\})*\}/g, "x").replace(/\$\{/g, "x");
    return [...t.matchAll(/(?:href=\{?|href: |location\.href = |redirect\(|(?:api\.(?:get|post|patch|del)|useApi)(?:<[^(]*>)?\(|fetch\()\s*["'`](\/[^"'`\s]*)["'`]/g)].map((m) => [f, m[1]]);
  });
  expect(found.length).toBeGreaterThan(150);
  expect(found.filter(([, h]) => !leadsSomewhere(h.replace(/x$/, (x) => x)))).toEqual([]);
});

/* ---------- people ---------- */
const DAILY: Path[] = ["/app", "/app/members", "/app/renewals", "/app/inbox", "/app/payments", "/app/approvals", "/app/attendance", "/app/whatsapp", "/app/account"];
const OWNER: Path[] = [...DAILY, "/app/import", "/app/settings", "/app/billing"], MANAGER: Path[] = [...DAILY, "/app/import", "/app/settings"], TRAINER: Path[] = ["/app/members", "/app/attendance", "/app/account"];
describe.each([["a computer", false], ["a phone", true]])("every screen, on the real app, on %s", (_, phone) => {
  beforeAll(async () => { nav.phone = phone; await sql()`update gymdost.subscriptions set status = 'trialing' where gym_id = ${busy.gymId}`; await admin.ok("POST", `/api/admin/gyms/${busy.gymId}/visit`, { reason: "Asked for help" }).catch(() => {}); });
  it("works in a gym that opened a minute ago", () => tour("a new owner", fresh.owner, OWNER));
  it("works for the owner", () => tour("the owner", busy.owner, OWNER));
  it("works for each role, and the menu has only what they can use", async () => {
    await tour("a manager", staff.manager, MANAGER); await tour("a receptionist", staff.receptionist, DAILY); await tour("a trainer", staff.trainer, TRAINER);
  });
  it("lets Nafaro support look and nothing else", () => tour("support", admin, OWNER.filter((p) => p !== "/app/import"), { stopped: true }));
  it("shows a receipt and an invoice", async () => {
    nav.id = paymentId; let s = await visit(staff.receptionist, `/app/payments/${paymentId}`, Receipt);
    expect(s).toMatchObject({ failed: [], errors: [] }); expect(s.said).toMatch(/Pays Today/); expect(s.said).toMatch(/5,000/); expect(s.said).not.toMatch(BROKEN);
    nav.id = invoiceId; s = await visit(busy.owner, `/app/billing/invoice/${invoiceId}`, InvoicePage);
    expect(s).toMatchObject({ failed: [], errors: [] }); expect(s.said).toMatch(/2,500/); expect(s.said).not.toMatch(BROKEN);
  });
  it("sends only the owner to Billing when an invoice is late", async () => {
    await sql()`update gymdost.subscriptions set status = 'past_due' where gym_id = ${busy.gymId}`;
    expect((await visit(busy.owner, "/app/account", Account)).notice).toMatch(/Pay it under Billing/);
    expect((await visit(staff.receptionist, "/app/account", Account)).notice).toBe("This gym's Nafaro invoice is overdue. The owner can pay it under Billing.");
  });
  it("shows everything and changes nothing once the plan has stopped", async () => {
    await sql()`update gymdost.subscriptions set status = 'suspended' where gym_id = ${busy.gymId}`;
    await tour("the owner of a stopped gym", busy.owner, OWNER, { stopped: true, ownPlan: true });
    await tour("a manager of a stopped gym", staff.manager, MANAGER, { stopped: true }); await tour("a receptionist of a stopped gym", staff.receptionist, DAILY, { stopped: true });
    await tour("support in a stopped gym", admin, OWNER.filter((p) => p !== "/app/import"), { stopped: true });
  });
  it("works in the admin area", async () => {
    await admin.ok("DELETE", "/api/admin/visit");
    nav.id = busy.gymId;
    for (const [path, Page] of [["/admin", AdminGyms], [`/admin/gyms/${busy.gymId}`, AdminGym], ["/admin/invoices", AdminInvoices], ["/admin/leads", AdminLeads], ["/admin/health", AdminHealth]] as const) {
      const s = await visit(admin, path, Page, (p) => <AdminShell needsTwoStep={false}>{p.children}</AdminShell>);
      expect(s, path).toMatchObject({ failed: [], errors: [] }); expect(s.said, path).not.toMatch(BROKEN);
      for (const l of s.links) expect(leadsSomewhere(l), l).toBe(true);
    }
  });
});
