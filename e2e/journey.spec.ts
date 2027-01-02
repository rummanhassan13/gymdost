import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";
import postgres from "postgres";
import { adminWindow, DATABASE } from "./admin";

/** A new gym's first day in a real browser: sign up, add a member, take money, remind, receive a screenshot. Pictures of every page go to test-results/screens. */
const PASSWORD = "strong horse 42";
const phone = (n: number) => `0300 ${String(1_000_000 + ((Date.now() % 800_000) + n))}`;
const problems: string[] = [];
const watch = (p: Page) => {
  p.on("console", (m: ConsoleMessage) => { if (m.type() === "error" && !/status of 40[139]/.test(m.text())) problems.push(`${p.url()}: ${m.text()}`); });
  p.on("pageerror", (e) => problems.push(`${p.url()}: ${e.message}`));
};
/** A missing name or number must never show up as a word on the screen. */
const complete = async (p: Page, name: string) => expect(await p.locator("body").innerText(), name).not.toMatch(/\b(null|undefined|NaN)\b/);
const shot = async (p: Page, name: string) => { await p.waitForLoadState("networkidle"); await p.screenshot({ path: `test-results/screens/${name}.png`, fullPage: true }); await complete(p, name); };
/** Nothing may stick out sideways on a phone. */
const fits = async (p: Page, name: string) => expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(1);
const ok = async <T,>(r: { ok(): boolean; text(): Promise<string>; json(): Promise<T> }) => { if (!r.ok()) throw new Error(await r.text()); return r.json(); };

const PAGES = ["", "/inbox", "/renewals", "/members", "/payments", "/approvals", "/attendance", "/whatsapp", "/import", "/billing", "/settings", "/account"];

test("a gym's first day", async ({ page, browser, baseURL }) => {
  watch(page);
  await page.goto("/signup");
  await page.getByLabel("Your name").fill("Kashif Example");
  await page.getByLabel("Gym name").fill("Example Fitness");
  await page.getByLabel("Area").fill("Johar Town");
  await page.getByLabel("City").fill("Lahore");
  await page.getByLabel(/Mobile number/).fill(phone(0));
  await page.getByLabel(/^Password/).fill(PASSWORD);
  await page.getByRole("checkbox").check();
  await shot(page, "signup");
  await page.getByRole("button", { name: "Create my gym" }).click();
  await page.waitForURL("**/waiting");
  await expect(page.getByText("Example Fitness is waiting for our team")).toBeVisible();
  await shot(page, "waiting");

  // Nafaro's own team sees them and lets them in; the waiting page opens the dashboard by itself
  const db = postgres(DATABASE, { max: 1 });
  await db`insert into gymdost.site_visits (day, page, source, device, visits, views) select (now() at time zone 'Asia/Karachi')::date - d, p.page, s.source, s.device, (p.share * s.share * (40 - d) / 12)::int, (p.share * s.share * (40 - d) / 8)::int
    from generate_series(0, 20) d, (values ('/', 5), ('/pricing', 2), ('/signup', 1)) p(page, share), (values ('instagram', 'phone', 3), ('google', 'phone', 2), ('direct', 'computer', 1), ('tiktok', 'phone', 1)) s(source, device, share)`; // made-up numbers, for the picture
  await db.end();
  const team = await adminWindow(browser, baseURL!), a = await team.newPage(); watch(a);
  await a.request.post("/api/jobs/tick", { headers: { "x-gateway-secret": "e2e-gateway" } });
  await a.goto("/admin/signups");
  await expect(a.getByText("Example Fitness").first()).toBeVisible();
  await shot(a, "admin-signups");
  await a.getByRole("button", { name: "Activate Example Fitness" }).click();
  await a.screenshot({ path: "test-results/screens/admin-activate.png" });
  await a.getByRole("button", { name: "Start the free days" }).click();
  await expect(a.getByRole("link", { name: "Send on WhatsApp" })).toBeVisible();
  await a.screenshot({ path: "test-results/screens/admin-tell.png" });
  await page.getByRole("button", { name: "Check again" }).click();
  await page.waitForURL("**/app");
  for (const [p, name] of [["/admin", "admin-gyms"], ["/admin/usage", "admin-usage"]]) { await a.goto(p); await expect(a.locator("main h1")).toBeVisible(); await shot(a, name); }
  const pocket = await adminWindow(browser, baseURL!, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), q = await pocket.newPage(); watch(q);
  for (const p of ["/admin/signups", "/admin/usage"]) { await q.goto(p); await expect(q.locator("main h1")).toBeVisible(); await shot(q, `phone${p.replaceAll("/", "-")}`); await fits(q, p); }
  await pocket.close(); await team.close();
  await expect(page.getByText("Example Fitness").first()).toBeVisible();
  await shot(page, "today-new-gym");

  const api = page.request;
  await ok(await api.patch("/api/gym", { data: { raastId: "0300-0000000", accountTitle: "Example Fitness" } }));
  const [plan] = await ok<any[]>(await api.get("/api/plans"));
  const me = await ok<any>(await api.get("/api/me"));
  const day = (n: number) => new Date(Date.parse(me.today) + n * 86_400_000).toISOString().slice(0, 10);
  const names = ["Ayesha Sample", "Bilal Sample", "Hamza Sample", "Sana Sample", "Usman Sample", "Zara Sample"];
  const ids: string[] = [];
  for (const [i, name] of names.entries()) ids.push((await ok<any>(await api.post("/api/members", { data: { name, phone: phone(i + 1).replace(/^0/, "+92").replace(" ", ""), planId: plan.id, joinDate: day(-60), dueDate: day([-20, -5, -1, 0, 3, 20][i]), optIn: true, lang: ["en", "roman", "ur"][i % 3] } }))).id);

  // Take a cash payment by hand
  await page.goto("/app/members");
  await page.getByText("Hamza Sample").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot(page, "member-drawer");
  await page.getByRole("dialog").getByRole("button", { name: /pay/i }).first().click();
  await page.getByRole("button", { name: /^Record/ }).last().click();
  await expect(page.getByText(/receipt/i).first()).toBeVisible();
  expect((await ok<any>(await api.get(`/api/members/${ids[2]}`))).member.dueDate > me.today).toBe(true);

  // A member opens their link on a phone and sends a receipt picture
  await ok(await api.post("/api/messages/remind", { data: { memberIds: [ids[3]], template: "today" } }));
  const todo = JSON.stringify(await ok<any>(await api.get("/api/messages?view=todo")));
  const link = todo.match(/\/p\/[\w-]{43}/)![0];
  const member = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const phonePage = await member.newPage(); watch(phonePage);
  await phonePage.goto(link);
  await shot(phonePage, "phone-member-fee"); await fits(phonePage, "fee page");
  const [sample] = (await import("node:fs")).readdirSync("tests/fixtures/receipts").filter((f) => /\.(png|jpe?g)$/.test(f));
  await phonePage.locator("input[type=file]").first().setInputFiles(`tests/fixtures/receipts/${sample}`);
  const send = phonePage.locator("main button[type=submit], main button").filter({ hasText: /send|bhej|upload|بھیج/i }).first();
  if (await send.isVisible().catch(() => false)) await send.click();
  await expect.poll(async () => (await ok<any>(await api.get("/api/me"))).pendingInbox, { timeout: 30_000 }).toBe(1);
  await shot(phonePage, "phone-member-sent");
  await expect.poll(async () => JSON.stringify(await ok<any>(await api.get("/api/inbox"))), { timeout: 60_000 }).toContain('"readStatus":"done"');

  // Every screen, on a computer and on a phone, with no errors and nothing sticking out
  const small = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, storageState: await page.context().storageState() });
  const s = await small.newPage(); watch(s);
  for (const p of PAGES) {
    const name = p.slice(1) || "today";
    await page.goto(`/app${p}`);
    await expect(page.locator("main h1").first()).toBeVisible();
    await shot(page, name);
    await s.goto(`/app${p}`);
    await expect(s.locator("main h1").first()).toBeVisible();
    await shot(s, `phone-${name}`); await fits(s, name);
  }
  for (const p of ["", "pricing", "security", "privacy", "terms", "login"]) {
    await page.goto(`/${p}`); await shot(page, `site-${p || "home"}`);
    await s.goto(`/${p}`); await shot(s, `phone-site-${p || "home"}`); await fits(s, `/${p}`);
  }

  // One-tap WhatsApp opens the right chat with the text ready
  await page.goto("/app/whatsapp");
  await page.getByRole("button", { name: /start sending/i }).first().click();
  const wa = page.getByRole("link", { name: /open whatsapp/i }).first();
  await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\/923\d{9}\?text=/);
  await shot(page, "whatsapp-sending");

  // QR check-in on the member's phone
  await page.goto("/app/attendance");
  expect(problems, problems.join("\n")).toEqual([]);
});
