import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
const URL = "http://127.0.0.1:4300/", out = "shots", FRAMES = process.env.FRAMES === "1";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
const sizes = [{ name: "phone", viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, { name: "computer", viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, { name: "tablet", viewport: { width: 820, height: 1100 }, deviceScaleFactor: 1 }];
const notes: any = {};
await Promise.all(sizes.map(async ({ name, ...o }) => {
  const c = await b.newContext({ ...o, reducedMotion: "reduce" }), p = await c.newPage();
  await p.goto(URL, { waitUntil: "networkidle" });
  await p.evaluate(async () => { document.querySelectorAll("img").forEach((i) => (i.loading = "eager")); await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); });
  await p.screenshot({ path: `${out}/${name}-first-screen.png` });
  await p.screenshot({ path: `${out}/${name}-full.png`, fullPage: true });
  notes[name] = await p.evaluate(() => ({ sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, height: document.documentElement.scrollHeight }));
  await c.close();
}));
if (FRAMES) await Promise.all(sizes.slice(0, 2).map(async ({ name, ...o }) => {
  mkdirSync(`${out}/frames-${name}`, { recursive: true });
  const c = await b.newContext(o), p = await c.newPage();
  await p.clock.install(); await p.clock.pauseAt(Date.now() + 1000);
  await p.goto(URL, { waitUntil: "load" });
  for (let i = 0; i < 100; i++) { await p.screenshot({ path: `${out}/frames-${name}/${String(i).padStart(3, "0")}.jpg`, type: "jpeg", quality: 85, scale: "css" }); await p.clock.runFor(33); }
  await c.close();
}));
// A slow phone on a slow connection, first visit
{
  const { name, ...o } = sizes[0], c = await b.newContext(o), p = await c.newPage(), cdp = await c.newCDPSession(p);
  let bytes = 0; const big: any[] = [];
  await cdp.send("Network.enable"); cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
  p.on("response", async (r) => big.push([r.url().split("/").pop()!.slice(0, 50), Number(r.headers()["content-length"] ?? 0)]));
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await p.addInitScript(() => { (window as any).m = {}; new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as any).m[e.entryType === "paint" ? e.name : "lcp"] = Math.round(e.startTime); }).observe({ type: "largest-contentful-paint", buffered: true }); new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as any).m[e.name] = Math.round(e.startTime); }).observe({ type: "paint", buffered: true }); });
  await p.goto(URL, { waitUntil: "commit" });
  await p.waitForFunction(() => { const i = document.getElementById("nafaro-intro"); return i && i.hidden && document.querySelector("footer"); });
  const done = await p.evaluate(() => Math.round(performance.now()));
  await p.waitForLoadState("networkidle");
  notes.slowPhone = { ...(await p.evaluate(() => (window as any).m)), introGone: done, kilobytes: Math.round(bytes / 1024), big: big.sort((a, z) => z[1] - a[1]).slice(0, 14) };
  await c.close();
}
writeFileSync(`${out}/notes.json`, JSON.stringify(notes, null, 1)); console.log(JSON.stringify(notes));
await b.close();
