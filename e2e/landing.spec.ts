import { expect, test, type Page } from "@playwright/test";

/** The landing page and the logo animation that opens it on a first visit. */
const intro = (p: Page) => p.locator("#nafaro-intro");
const logo = (p: Page) => p.locator("header [data-intro-home]");

test("the opening animation plays once, by itself, and leaves the page as it is", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(e.message));
  await page.goto("/", { waitUntil: "commit" });
  await expect(intro(page)).toBeVisible();
  await expect(logo(page)).toBeHidden();
  await expect(intro(page)).toBeHidden({ timeout: 6000 });
  await expect(logo(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("one dashboard.");
  await page.reload();
  await expect(logo(page)).toBeVisible();
  await expect(intro(page)).toBeHidden();
  expect(problems).toEqual([]);
});

for (const [how, act] of [
  ["a tap", (p: Page) => p.mouse.click(200, 300)],
  ["the Skip button", (p: Page) => p.getByRole("button", { name: "Skip" }).click()],
  ["a key", (p: Page) => p.keyboard.press("Escape")],
  ["scrolling", (p: Page) => p.mouse.wheel(0, 300)],
] as const) {
  test(`${how} closes the animation at once`, async ({ page }) => {
    await page.goto("/", { waitUntil: "commit" });
    await expect(intro(page)).toBeVisible();
    await act(page);
    await expect(intro(page)).toBeHidden({ timeout: 700 });
  });
}

test("no animation for reduced motion, for a link to a section, or without JavaScript", async ({ browser, baseURL }) => {
  for (const [options, path] of [[{ reducedMotion: "reduce" }, "/"], [{}, "/#demo"], [{ javaScriptEnabled: false }, "/"]] as const) {
    const c = await browser.newContext({ ...options, baseURL }), p = await c.newPage();
    await p.goto(path);
    await expect(logo(p)).toBeVisible();
    await expect(intro(p)).toBeHidden();
    await c.close();
  }
});

test("every public page fits a small phone and says Nafaro", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/#dashboard", "/pricing", "/security", "/privacy", "/terms", "/login", "/signup", "/forgot", "/link/not-a-link"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(1);
    await expect(page, path).toHaveTitle(/Nafaro/);
    await expect(page.getByRole("img", { name: "Nafaro" }).first(), path).toBeVisible();
    await expect(page.locator("body"), path).not.toContainText(/gymdost/i, { useInnerText: true });
  }
});

test("the demo form says what is missing, works from the keyboard and keeps the ad's name", async ({ page }) => {
  let sent: Record<string, unknown> | undefined;
  await page.route("**/api/leads", (r) => { sent = r.request().postDataJSON(); return r.fulfill({ json: { ok: true } }); });
  await page.goto("/pricing?utm_source=instagram&utm_campaign=launch&fbclid=secret");
  await page.getByRole("main").getByRole("link", { name: "Book a demo" }).first().click();
  const book = page.getByRole("button", { name: "Book my demo" });
  await book.click();
  await expect(page.getByLabel("Your name")).toBeFocused();
  await expect(page.getByText("Please tell us your gym's name.")).toBeVisible();
  await page.keyboard.type("Ali Khan"); await page.keyboard.press("Tab"); await page.keyboard.type("0300 1112223"); await page.keyboard.press("Tab"); await page.keyboard.type("Iron Gym"); await page.keyboard.press("Enter");
  await expect(page.getByText("Thanks, Ali.")).toBeVisible();
  expect(sent).toMatchObject({ gym: "Iron Gym", visit: { source: "instagram", campaign: "launch", click: "facebook", page: "/pricing" } });
  expect(JSON.stringify(sent)).not.toContain("secret");
});

test("our own count hears of each page once, and who only moves around hasn't arrived again", async ({ browser, baseURL }) => {
  const c = await browser.newContext({ baseURL });
  await c.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false })); // we don't count automatic browsers
  const p = await c.newPage(), heard: [string, boolean][] = [];
  await p.route("**/api/visit", (r) => { const b = r.request().postDataJSON(); heard.push([b.page, b.arrived]); return r.fulfill({ json: { ok: true } }); });
  await p.goto("/security?utm_source=instagram");
  await expect.poll(() => heard.length).toBe(1);
  await p.getByRole("link", { name: "Pricing", exact: true }).first().click();
  await p.waitForURL("**/pricing");
  await expect.poll(() => heard.length).toBe(2);
  await p.reload();
  await expect.poll(() => heard.length).toBe(3);
  expect(heard).toEqual([["/security", true], ["/pricing", false], ["/pricing", false]]);
  expect(await c.cookies()).toEqual([]);
  await c.close();
});

test("the door section, on a phone and on a computer", async ({ browser, baseURL }) => {
  for (const [name, options] of [["phone", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }], ["computer", { viewport: { width: 1440, height: 900 } }]] as const) {
    const c = await browser.newContext({ ...options, baseURL }), p = await c.newPage();
    await p.goto("/#demo"); // no opening animation
    const section = p.locator("section", { has: p.getByRole("heading", { name: "The door knows who has paid" }) }), photo = section.locator('img[src*="lifter"]');
    await p.evaluate(() => { const s = [...document.querySelectorAll("section")].find((x) => x.textContent!.includes("The door knows"))!; scrollTo(0, s.getBoundingClientRect().bottom + scrollY - innerHeight - 4); });
    await p.waitForTimeout(1800); // everything has come to rest
    await expect(photo).toBeInViewport();
    expect(await photo.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth)).toBe(1242);
    await p.screenshot({ path: `test-results/screens/door-${name}.png` });
    await c.close();
  }
});
