import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("shots", { recursive: true });
const b = await chromium.launch(), out = [];
for (const [name, viewport] of [["computer", { width: 1440, height: 900 }], ["tablet", { width: 820, height: 1100 }], ["phone", { width: 360, height: 780 }]]) {
  const c = await b.newContext({ viewport, reducedMotion: "reduce" }), p = await c.newPage(), errs = [];
  await c.route(/google/, (r) => r.abort());
  p.on("console", (m) => m.type() === "error" && !/google|ERR_FAILED/.test(m.text()) && errs.push(m.text().slice(0, 200))); p.on("pageerror", (e) => errs.push("PAGE " + e.message));
  for (const path of ["/pricing", "/terms", "/privacy"]) {
    const res = await p.goto("http://127.0.0.1:4300" + path, { waitUntil: "load" }); await p.waitForTimeout(1500);
    const o = { name, path, status: res.status(), wide: await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), cut: await p.evaluate(() => [...document.querySelectorAll("main *")].filter((e) => e.children.length === 0 && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.textContent.slice(0, 50)).slice(0, 5)) };
    await p.screenshot({ path: `shots/${path.slice(1)}-${name}.png`, fullPage: true });
    if (path === "/pricing") {
      const s = p.locator('main input[type="range"]'); o.sliders = await s.count(); o.calc = {};
      for (const v of [20, 150, 160, 300, 310, 1000]) { await s.first().fill(String(v)); o.calc[v] = (await s.first().locator("xpath=ancestor::div[1]").innerText()).replace(/\s+/g, " "); }
      await p.getByRole("link", { name: "Book a demo" }).last().scrollIntoViewIfNeeded(); await p.locator("main").getByRole("link", { name: "Book a demo" }).first().click(); await p.waitForTimeout(2500);
      o.demo = p.url(); o.formSeen = await p.getByLabel("Your name").isVisible(); 
    }
    out.push(o);
  }
  out.push({ name, errs }); await c.close();
}
writeFileSync("shots/notes.json", JSON.stringify(out, null, 1)); console.log(JSON.stringify(out, null, 1)); await b.close();
