import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium, type BrowserContext, type Page } from "@playwright/test";
import { FakeDevice } from "./scripts/fake-device";

const URL_ = process.env.APP_URL!;
mkdirSync("shots", { recursive: true });
const password = readFileSync("/tmp/demo.txt", "utf8").match(/demo-[\w-]{8}/)![0];
const adminLink = readFileSync("/tmp/admin.txt", "utf8").match(/\/link\/[\w-]+/)![0];
const PC = { viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25, timezoneId: "Asia/Karachi" };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "Asia/Karachi" };

async function main() {
  const b = await chromium.launch();
  const step = async (name: string, fn: () => Promise<void>) => { try { await fn(); console.log("ok   " + name); } catch (e) { console.log(`FAIL ${name}: ${(e as Error).message.split("\n").slice(0, 4).join(" | ")}`); } };
  const shot = async (p: Page, name: string) => { await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(500); await p.screenshot({ path: `shots/${name}.png` }); const bad = (await p.locator("body").innerText()).match(/.*\b(null|undefined|NaN)\b.*/g); if (bad) console.log(`FAIL words on ${name}: ${bad.slice(0, 3).join(" | ")}`); };
  const lower = async (p: Page, name: string) => { const [h, v] = await p.evaluate(() => [document.documentElement.scrollHeight, innerHeight]); for (let i = 1; i <= 3 && h > v * i + 60; i++) { await p.evaluate((y) => scrollTo(0, y), Math.min(h - v, v * i - 90 * i)); await p.waitForTimeout(250); await p.screenshot({ path: `shots/${name}-lower${i}.png` }); } await p.evaluate(() => scrollTo(0, 0)); };
  const ok = async (r: any) => { if (!r.ok()) throw new Error(`${r.url()} ${await r.text()}`); return r.json(); };
  const both = async (ctx: BrowserContext) => [ctx, await b.newContext({ ...PHONE, storageState: await ctx.storageState() })] as const;

  const o = await b.newContext(PC); const api = o.request;
  await ok(await api.post(URL_ + "/api/auth/login", { data: { identifier: "demo@example.com", password } }));
  await fetch(URL_ + "/api/jobs/tick", { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET! } });
  const members: any[] = await ok(await api.get(URL_ + "/api/members"));
  const [pc, ph] = await both(o); const p = await pc.newPage(), m = await ph.newPage();

  // A stand-in door machine that really talks to the app
  let device: FakeDevice | undefined, timer: any;
  await step("door machine", async () => {
    await ok(await api.post(URL_ + "/api/devices", { data: { serial: "CKJF200000001", name: "Main door" } }));
    const d = (await ok(await api.get(URL_ + "/api/devices"))); const dev = (d.devices ?? d)[0];
    device = new FakeDevice({ url: dev.address, serial: "CKJF200000001" });
    await device.start();
    for (let i = 0; i < 40; i++) await device.poll();
    const good = members.filter((x) => x.access).slice(0, 5), bad = members.filter((x) => !x.access && x.status === "overdue").slice(0, 2);
    for (const x of [...good.slice(0, 3), ...bad, ...good.slice(3)]) { device.enrol(x.code); device.scan(x.code); await device.upload(); await new Promise((r) => setTimeout(r, 1100)); }
    timer = setInterval(() => void device!.poll().catch(() => {}), 15_000);
  });

  // Front desk: invited and joined like a real colleague
  const inv = await ok(await api.post(URL_ + "/api/staff", { data: { name: "Dua Demo", phone: "0390 7654321", role: "receptionist" } }));
  const desk = await b.newContext(PC);
  await ok(await desk.request.post(URL_ + "/api/auth/link", { data: { token: inv.url.split("/link/")[1], password: "strong horse 42" } }));
  const waiting = members.find((x) => x.status === "active");
  await ok(await desk.request.post(URL_ + "/api/approvals", { data: { memberId: waiting.id, kind: "freeze", payload: { days: 14 }, reason: "Going to Karachi for work" } }));

  const visit = async (pg: Page, path: string, name: string) => step(name, async () => { await pg.goto(URL_ + path); await pg.locator("main h1").first().waitFor(); await shot(pg, name); if (name.endsWith("computer")) await lower(pg, name); });
  for (const [pg, k] of [[p, "computer"], [m, "phone"]] as const) {
    await visit(pg, "/app", `owner-today-${k}`);
    await visit(pg, "/app/members", `owner-members-${k}`);
    await visit(pg, "/app/renewals", `owner-renewals-${k}`);
    await visit(pg, "/app/inbox", `owner-inbox-${k}`);
    await step(`owner-inbox-open-${k}`, async () => { await pg.getByRole("list", { name: "Screenshots" }).getByRole("button").first().click({ timeout: 8000 }); await shot(pg, `owner-inbox-open-${k}`); });
    await visit(pg, "/app/attendance", `owner-door-${k}`);
    await visit(pg, "/app/payments", `owner-payments-${k}`);
    await visit(pg, "/app/whatsapp", `owner-whatsapp-${k}`);
    await step(`owner-whatsapp-send-${k}`, async () => { await pg.getByRole("button", { name: /start sending/i }).first().click({ timeout: 8000 }); await pg.getByRole("link", { name: /open whatsapp/i }).first().waitFor({ timeout: 8000 }); await shot(pg, `owner-whatsapp-send-${k}`); await pg.keyboard.press("Escape"); });
    await step(`owner-member-${k}`, async () => { await pg.goto(URL_ + "/app/members"); const x = members.find((y) => y.status === "overdue" && y.visits30 > 3) ?? members[0]; await pg.getByText(x.name).filter({ visible: true }).first().click({ timeout: 8000 }); await pg.getByRole("dialog").waitFor(); await shot(pg, `owner-member-${k}`); });
  }
  await visit(p, "/app/approvals", "owner-requests-computer");
  await visit(p, "/app/settings", "owner-settings-computer");
  await visit(p, "/app/billing", "owner-billing-computer");
  await visit(p, "/app/import", "owner-import-computer");
  await step("owner-import-sample", async () => { await p.getByRole("button", { name: /sample|example/i }).first().click({ timeout: 6000 }); await shot(p, "owner-import-sample-computer"); });
  await visit(p, "/app/account", "owner-account-computer");
  await step("owner-add-member", async () => { await p.goto(URL_ + "/app/members"); await p.getByRole("button", { name: /add member/i }).first().click({ timeout: 6000 }); await p.getByRole("dialog").waitFor(); await shot(p, "owner-add-member-computer"); });
  await step("receipt", async () => { await p.goto(URL_ + "/app/payments"); const href = await p.locator('a[href^="/app/payments/"]').first().getAttribute("href", { timeout: 6000 }); await p.goto(URL_ + href); await shot(p, "payment-receipt-computer"); });
  await step("landing pictures", async () => { const c = await b.newContext({ ...PC, viewport: { width: 1440, height: 940 }, deviceScaleFactor: 1.5, storageState: await o.storageState() }); const q = await c.newPage(); await q.goto(URL_ + "/app"); await q.locator("main h1").first().waitFor(); await shot(q, "for-landing-computer"); });
  await step("check-in page", async () => { const { url } = await ok(await api.get(URL_ + "/api/checkins/qr")); const q = await ph.newPage(); await q.goto(url); await shot(q, "member-check-in-phone"); });
  await step("invoice", async () => {
    execFileSync("psql", [process.env.DATABASE_URL!, "-c", "insert into gymdost.invoices (gym_id, number, plan, period_start, period_end, active_members, amount, due_date) select id, 'NAF-0001', 'standard', '2026-12-24', '2027-01-24', 128, 3200, '2026-12-31' from gymdost.gyms where slug like 'iron-republic%'"]);
    const v = await ok(await api.get(URL_ + "/api/billing")); await p.goto(URL_ + "/app/billing/invoice/" + v.invoices[0].id); await shot(p, "invoice-computer");
    execFileSync("psql", [process.env.DATABASE_URL!, "-c", "delete from gymdost.invoices where number = 'NAF-0001'"]);
  });
  await step("audit trail and history", async () => { await p.goto(URL_ + "/app/payments"); await p.getByRole("button", { name: "Audit trail" }).or(p.getByRole("tab", { name: "Audit trail" })).first().click({ timeout: 6000 }); await shot(p, "owner-audit-trail-computer"); });
  await step("inbox done", async () => { await p.goto(URL_ + "/app/inbox"); await p.getByRole("button", { name: "Done", exact: true }).or(p.getByRole("tab", { name: "Done" })).first().click({ timeout: 6000 }); await shot(p, "owner-inbox-done-computer"); });
  await step("dead link", async () => { const q = await ph.newPage(); await q.goto(URL_ + "/p/" + "a".repeat(43)); await shot(q, "member-dead-link-phone"); });

  const [dpc, dph] = await both(desk);
  for (const [ctx, k] of [[dpc, "computer"], [dph, "phone"]] as const) {
    const pg = await ctx.newPage();
    await visit(pg, "/app", `desk-today-${k}`);
    await step(`desk-take-payment-${k}`, async () => {
      await pg.goto(URL_ + "/app/renewals"); await pg.getByRole("button", { name: /^Record payment for/ }).filter({ visible: true }).first().click({ timeout: 8000 });
      await pg.getByRole("dialog").waitFor(); await shot(pg, `desk-take-payment-${k}`);
      await pg.getByRole("dialog").getByRole("button", { name: /^Record/ }).last().click(); await pg.getByText(/receipt/i).first().waitFor({ timeout: 8000 }); await shot(pg, `desk-payment-done-${k}`);
    });
  }

  await step("member phone", async () => {
    const x = members.find((y) => y.status === "due_soon" && y.optIn && y.lang === "roman");
    await ok(await api.post(URL_ + "/api/messages/remind", { data: { memberIds: [x.id], template: "before" } }));
    const link = JSON.stringify(await ok(await api.get(URL_ + "/api/messages?view=todo"))).match(/\/p\/[\w-]{43}/)![0];
    const pg = await (await b.newContext(PHONE)).newPage(); await pg.goto(URL_ + link); await shot(pg, "member-fee-phone");
  });

  await step("admin", async () => {
    for (const [name, gym, n] of [["Hassan Demo", "Example Gym Gulberg", 1], ["Sadia Demo", "Sample Ladies Gym", 2]] as const) {
      const c = await b.newContext(); await ok(await c.request.post(URL_ + "/api/auth/signup", { data: { name, gymName: gym, area: "Gulberg", city: "Lahore", phone: `0390 111111${n}`, email: "", password: "strong horse 42", acceptTerms: true } }));
      await ok(await c.request.post(URL_ + "/api/leads", { data: { name, gym, phone: `0390 222222${n}`, city: "Lahore", note: "Please visit next week" } }));
    }
    const a = await b.newContext(PC);
    await ok(await a.request.post(URL_ + "/api/auth/link", { data: { token: adminLink.split("/link/")[1], password: "strong horse 42" } }));
    const [apc, aph] = await both(a); const pg = await apc.newPage(), pm = await aph.newPage();
    await pg.goto(URL_ + "/admin"); await shot(pg, "admin-computer"); await pm.goto(URL_ + "/admin"); await shot(pm, "admin-phone");
    await pg.goto(URL_ + "/admin/leads"); await shot(pg, "admin-leads-computer");
    await pg.goto(URL_ + "/admin"); await pg.getByText("Iron Republic").first().click({ timeout: 8000 }); await shot(pg, "admin-gym-computer");
  });
  await step("wrong address", async () => { const w = await b.newContext(PC); const pg = await w.newPage(); await pg.goto(URL_ + "/nope"); await shot(pg, "wrong-address-computer"); await pg.goto(URL_ + "/forgot"); await pg.getByLabel("Phone or email").fill("x@example.com"); await pg.getByRole("button", { name: "Send the link" }).click(); await pg.getByText("Ask for a new link").waitFor({ timeout: 8000 }); await pg.keyboard.press("Tab"); await shot(pg, "forgot-computer"); });
  await step("import without dates", async () => { const pg = await pc.newPage(); await pg.goto(URL_ + "/app/import"); await pg.getByLabel("Member list file").setInputFiles({ name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Mobile,Package,Status\nAli Khan,03900000001,Monthly,Active\nSana Bibi,03900000002,Monthly,Left") }); await pg.getByText("no due date").waitFor({ timeout: 8000 }); await pg.waitForTimeout(1500); await shot(pg, "import-no-dates-computer"); });
  await step("desk plan choice", async () => { const pg = await dpc.newPage(); await pg.goto(URL_ + "/app/members"); await pg.getByText(members[0].name).filter({ visible: true }).first().click(); await pg.getByRole("dialog").getByRole("button", { name: /edit/i }).first().click({ timeout: 8000 }); await pg.waitForTimeout(500); console.log("plans at the desk: " + (await pg.locator("select option").allInnerTexts()).join(" | ")); await shot(pg, "desk-edit-member-computer"); });
  await step("website", async () => { const w = await b.newContext(PC); const pg = await w.newPage(); await pg.goto(URL_ + "/"); await shot(pg, "website-computer"); });
  clearInterval(timer);
  await b.close(); process.exit(0);
}
void main();
