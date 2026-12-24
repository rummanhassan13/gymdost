import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const URL = "http://127.0.0.1:4300/", out = "shots", FRAMES = process.env.FRAMES === "1";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const sizes = [{ name: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { name: "computer", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, { name: "tablet", viewport: { width: 820, height: 1100 }, deviceScaleFactor: 1 }];
const notes = {};
const PAGES = { landing: "", pricing: "pricing", "your-data": "security", privacy: "privacy", terms: "terms", "sign-in": "login", "sign-up": "signup", forgot: "forgot" };
await Promise.all(sizes.slice(0, 2).map(async ({ name, ...o }) => {
  const c = await b.newContext({ ...o, reducedMotion: "reduce" }), p = await c.newPage();
  for (const [page, path] of Object.entries(PAGES)) {
    await p.goto(URL + path, { waitUntil: "networkidle" });
    await p.evaluate(async () => { document.querySelectorAll("img").forEach((i) => (i.loading = "eager")); await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
    await p.screenshot({ path: `${out}/${page}-${name}.png`, fullPage: true });
    notes[page + "-" + name] = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  }
  await c.close();
}));
writeFileSync(`${out}/notes.json`, JSON.stringify(notes, null, 1)); console.log(JSON.stringify(notes));
await b.close();
