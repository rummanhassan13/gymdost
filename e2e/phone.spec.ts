import { expect, test } from "@playwright/test";
import { activateFor } from "./admin";

/** The phone app in a real browser: opening it, moving around, taking a payment, staying signed in and signing out. */
const PASSWORD = "strong horse 42";
const phone = (n: number) => `0300 ${String(2_000_000 + ((Date.now() % 800_000) + n))}`;
const ok = async <T,>(r: { ok(): boolean; text(): Promise<string>; json(): Promise<T> }) => { if (!r.ok()) throw new Error(await r.text()); return r.json(); };

test("the installed app", async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const c = await browser.newContext({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, timezoneId: "Asia/Karachi" });
  // As if it was opened from the home screen
  await c.addInitScript(() => { const m = matchMedia.bind(window); window.matchMedia = (q) => (q.includes("display-mode: standalone") ? { ...m("all"), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as unknown as MediaQueryList : m(q)); });
  const api = c.request, p = await c.newPage(), problems: string[] = [];
  p.on("console", (m) => { if (m.type() === "error" && !/status of 40[139]/.test(m.text())) problems.push(m.text()); });
  p.on("pageerror", (e) => problems.push(e.message));
  await ok(await api.post("/api/auth/signup", { data: { name: "Kashif Example", gymName: "Pocket Fitness", area: "Johar Town", city: "Lahore", phone: phone(0), email: "", password: PASSWORD, acceptTerms: true } }));
  await p.goto("/app");
  await expect(p.getByText("Pocket Fitness is waiting for our team")).toBeVisible();
  await expect(p.locator("#nafaro-opening")).toBeHidden({ timeout: 15_000 });
  await p.screenshot({ path: "test-results/screens/phone-waiting.png" });
  await activateFor(browser, baseURL!, api);
  await p.getByRole("button", { name: "Check again" }).tap();
  await p.waitForURL("**/app");
  await p.evaluate(() => sessionStorage.clear()); // as if it is opened for the first time again
  const [plan] = await ok<any[]>(await api.get("/api/plans"));
  const { today } = await ok<any>(await api.get("/api/me")), lately = new Date(Date.parse(today) - 5 * 86_400_000).toISOString().slice(0, 10);
  await ok(await api.post("/api/members", { data: { name: "Hamza Sample", phone: phone(1).replace(/^0/, "+92").replace(" ", ""), planId: plan.id, joinDate: lately, dueDate: lately, optIn: true } }));

  // The logo plays when the app opens, gets out of the way by itself, and doesn't play again on a reload
  const opening = p.locator("#nafaro-opening");
  const asked = p.waitForResponse((r) => r.url().endsWith("/api/account/app-session"));
  await p.goto("/app");
  await expect(opening).toBeVisible();
  await expect(opening).toBeHidden({ timeout: 15_000 });
  await expect(p.locator("main h1")).toContainText("Today at Pocket Fitness");
  await p.reload();
  await expect(p.locator("main h1")).toBeVisible();
  await expect(opening).toBeHidden();

  // It keeps the person signed in for longer than a browser does
  expect((await asked).status()).toBe(200);
  await ok(await api.get("/api/me"));
  expect((await c.cookies()).find((k) => k.name.endsWith("gd_session"))!.expires * 1000 - Date.now()).toBeGreaterThan(300 * 86_400_000);

  // Around the app with the bar at the bottom
  const bar = p.getByRole("navigation", { name: "Main" });
  for (const [tab, title] of [["Receipts", "Receipts"], ["Members", "Members"], ["More", "More"], ["Today", "Today at"]]) {
    await bar.getByRole("link", { name: new RegExp(tab) }).tap();
    await expect(p.locator("main h1")).toContainText(title);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), tab).toBeLessThanOrEqual(1);
  }

  // A payment from the yellow button
  await p.getByRole("button", { name: "Add something" }).tap();
  await p.getByRole("button", { name: "Record payment" }).tap();
  await p.getByRole("dialog").getByRole("button", { name: /Hamza Sample/ }).tap();
  await p.getByRole("dialog").getByRole("button", { name: /^Record PKR/ }).tap();
  await expect(p.getByRole("dialog").getByRole("button", { name: "Done" })).toBeVisible();
  await p.getByRole("dialog").getByRole("button", { name: "Done" }).tap();
  expect((await ok<any>(await api.get("/api/payments"))).payments?.length ?? 1).toBeGreaterThan(0);

  // Signed out means out, also with Back
  await bar.getByRole("link", { name: /More/ }).tap();
  await p.getByText("Sign out").first().tap();
  await p.getByRole("dialog").getByRole("button", { name: "Sign out" }).tap();
  await p.waitForURL("**/login");
  await p.goBack().catch(() => {});
  await expect(p.getByLabel("Phone or email")).toBeVisible();
  expect(problems).toEqual([]);
});
