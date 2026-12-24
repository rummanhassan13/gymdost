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
  for (const [options, path] of [[{ reducedMotion: "reduce" }, "/"], [{}, "/#visit"], [{ javaScriptEnabled: false }, "/"]] as const) {
    const c = await browser.newContext({ ...options, baseURL }), p = await c.newPage();
    await p.goto(path);
    await expect(logo(p)).toBeVisible();
    await expect(intro(p)).toBeHidden();
    await c.close();
  }
});

test("every public page fits a small phone and says Nafaro", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/#features", "/pricing", "/security", "/privacy", "/terms", "/login", "/signup", "/forgot", "/link/not-a-link"]) {
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(1);
    await expect(page, path).toHaveTitle(/Nafaro/);
    await expect(page.getByRole("img", { name: "Nafaro" }).first(), path).toBeVisible();
    await expect(page.locator("body"), path).not.toContainText(/gymdost/i, { useInnerText: true });
  }
});
