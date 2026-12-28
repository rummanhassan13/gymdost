import { chromium, webkit } from "@playwright/test";
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
const U = process.env.APP_URL, WHAT = process.env.WHAT;
mkdirSync("shots", { recursive: true });
const password = readFileSync("/tmp/demo.txt", "utf8").match(/demo-[\w-]{8}/)[0];
const notes = { problems: [], wide: [], small: [], failed: [] };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, timezoneId: "Asia/Karachi" };
const cr = await chromium.launch(), wk = await webkit.launch();
const ok = async (r) => { if (!r.ok()) throw new Error(`${r.url()} ${await r.text()}`); return r.json(); };
const step = async (name, fn) => { try { await fn(); } catch (e) { notes.failed.push(`${name}: ${e.message.split("\n").slice(0, 4).join(" | ")}`); } };
const watch = (p, n) => { p.on("console", (m) => m.type() === "error" && !/status of 40[139]/.test(m.text()) && notes.problems.push(`${n} ${p.url()}: ${m.text().slice(0, 300)}`)); p.on("pageerror", (e) => notes.problems.push(`${n} ${p.url()}: ${e.message}`)); };
/** Sticks out sideways, text cut without dots, or tap targets that are too small */
const look = async (p, name) => {
  const r = await p.evaluate(() => {
    const top = [...document.querySelectorAll("[data-sheet]")].pop() ?? document.body, small = [], out = [];
    const d = document.documentElement;
    if (d.scrollWidth - d.clientWidth > 1) out.push(`page ${d.scrollWidth}`);
    for (const e of top.querySelectorAll("*")) { const r = e.getBoundingClientRect(); if (r.width && r.right > innerWidth + 2 && !e.closest(".no-bar,svg,[aria-hidden]") && getComputedStyle(e).position !== "fixed") { out.push(`${e.tagName} ${(e.textContent ?? "").slice(0, 30)} ${Math.round(r.right)}`); break; } }
    for (const e of top.querySelectorAll("button,a,select,input:not([type=checkbox],[type=file])")) { const r = e.getBoundingClientRect(); if (r.width > 2 && r.height > 2 && r.height < 38 && getComputedStyle(e).display !== "inline") small.push(`${e.tagName} "${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 28)}" ${Math.round(r.width)}x${Math.round(r.height)}`); }
    return { out, small: small.slice(0, 6), bad: /\b(null|undefined|NaN)\b/.test(document.body.innerText) };
  });
  if (r.out.length) notes.wide.push(`${name}: ${r.out.join("; ")}`); if (r.small.length) notes.small.push(`${name}: ${r.small.join("; ")}`); if (r.bad) notes.problems.push(`${name}: null/undefined on screen`);
};
const shot = async (p, name, full = false) => { await p.waitForLoadState("networkidle").catch(() => {}); await p.waitForTimeout(650); await p.screenshot({ path: `shots/${name}.png`, fullPage: full }); await look(p, name); };

const o = await cr.newContext(PHONE), api = o.request;
await ok(await api.post(U + "/api/auth/login", { data: { identifier: "demo@example.com", password } }));
await fetch(U + "/api/jobs/tick", { method: "POST", headers: { "x-gateway-secret": process.env.GATEWAY_SECRET } });
const members = await ok(await api.get(U + "/api/members"));
await step("desk request", async () => {
  const inv = await ok(await api.post(U + "/api/staff", { data: { name: "Dua Demo", phone: "0390 7654321", role: "receptionist" } }));
  const desk = await cr.newContext(PHONE);
  await ok(await desk.request.post(U + "/api/auth/link", { data: { token: inv.url.split("/link/")[1], password: "strong horse 42" } }));
  await ok(await desk.request.post(U + "/api/approvals", { data: { memberId: members.find((x) => x.status === "active").id, kind: "freeze", payload: { days: 14 }, reason: "Going to Karachi for work" } }));
  const d = await desk.newPage(); watch(d, "desk"); await d.goto(U + "/app"); await shot(d, "desk-today");
});
await step("reminders", async () => { await ok(await api.post(U + "/api/messages/remind", { data: { memberIds: members.filter((x) => x.status === "overdue" && x.optIn).slice(0, 6).map((x) => x.id), template: "overdue" } })); });
const late = members.find((y) => y.status === "overdue" && y.visits30 > 3) ?? members[0];
const login = async (c) => ok(await c.request.post(U + "/api/auth/login", { data: { identifier: "demo@example.com", password } }));
const installed = () => { const m = matchMedia.bind(window); window.matchMedia = (q) => q.includes("display-mode: standalone") ? { ...m("(min-width: 0px)"), matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q); try { sessionStorage.setItem("nafaro-open", "1"); } catch {} };
const PAGES = ["", "/inbox", "/members", "/more", "/renewals", "/payments", "/approvals", "/attendance", "/whatsapp", "/settings", "/billing", "/import", "/account"];
const state = await o.storageState();

async function tour(b, kind, opts, deep) {
  const c = await b.newContext({ ...PHONE, ...opts, storageState: deep ? undefined : state }); if (deep) { await login(c); await c.addInitScript(installed); } const p = await c.newPage(); watch(p, kind); p.setDefaultTimeout(9000);
  for (const x of PAGES) await step(`${kind} ${x || "today"}`, async () => { await p.goto(`${U}/app${x}`); await p.locator("main h1").first().waitFor(); await shot(p, `${kind}-${x.slice(1) || "today"}`); if (deep) await shot(p, `${kind}-${x.slice(1) || "today"}-full`, true); });
  if (!deep) return c.close();
  const open = async (name, path, fn) => step(`${kind} ${name}`, async () => { await p.goto(U + "/app" + path); await p.locator("main h1").first().waitFor(); await p.waitForLoadState("networkidle"); await fn(); await shot(p, `${kind}-${name}`); });
  const plus = () => p.getByRole("button", { name: "Add something" }).tap();
  await open("quick", "", plus);
  await open("quick-pay", "", async () => { await plus(); await p.getByRole("button", { name: "Record payment" }).tap(); });
  await open("quick-pay-form", "", async () => { await plus(); await p.getByRole("button", { name: "Record payment" }).tap(); await p.getByRole("dialog").getByRole("button").filter({ hasText: "PKR" }).first().tap(); });
  await open("quick-checkin", "", async () => { await plus(); await p.getByRole("button", { name: /Check someone in/ }).tap(); await p.waitForTimeout(400); await p.getByRole("dialog").locator("input").first().fill(late.name.slice(0, 5)); });
  await open("quick-checkin-no", "", async () => { await plus(); await p.getByRole("button", { name: /Check someone in/ }).tap(); await p.waitForTimeout(400); await p.getByRole("dialog").locator("input").first().fill(late.code ? String(late.code) : late.name); await p.waitForTimeout(500); await p.getByRole("dialog").getByRole("button").filter({ hasText: late.name }).first().tap(); await p.waitForTimeout(800); });
  await open("quick-add-member", "", async () => { await plus(); await p.getByRole("button", { name: "Add member" }).tap(); });
  await open("member", "/members", async () => { await p.getByText(late.name).first().tap(); await p.getByRole("dialog").waitFor(); });
  await step("member-full", async () => { await p.getByRole("dialog").evaluate((e) => e.scrollTo(0, 620)); await shot(p, `${kind}-member-lower`); });
  await open("members-search", "/members", async () => { await p.getByRole("searchbox").first().fill("Ali"); });
  await open("members-choose", "/members", async () => { await p.getByRole("button", { name: /Choose several/ }).first().tap(); await p.waitForTimeout(300); for (const i of [0, 1, 2]) await p.locator("main input[type=checkbox], main [role=checkbox]").nth(i).click({ force: true }); });
  await open("receipt", "/inbox", async () => { await p.locator("main button").filter({ hasText: "PKR" }).first().tap(); await p.getByRole("dialog").waitFor(); });
  await step("receipt lower", async () => { await p.getByRole("dialog").evaluate((e) => e.scrollTo(0, 560)); await shot(p, `${kind}-receipt-lower`); });
  await open("whatsapp-send", "/whatsapp", async () => { await p.getByRole("button", { name: /start sending/i }).first().tap(); await p.getByRole("link", { name: /open whatsapp/i }).first().waitFor(); });
  await open("settings-plans", "/settings?open=plans", async () => {});
  await open("settings-staff", "/settings?open=staff", async () => {});
  await open("settings-gym", "/settings", async () => { await p.locator("main button, main a").filter({ hasText: /gym/i }).first().tap(); });
  await open("payments-filter", "/payments", async () => { await p.getByRole("button", { name: /filter/i }).first().tap(); });
  await open("signout", "/more", async () => { await p.getByText("Sign out").first().tap(); });
  await c.close();
}
if (WHAT !== "film") {
  await Promise.all([tour(cr, "a", { userAgent: "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36" }, true), tour(wk, "i", { viewport: { width: 393, height: 852 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" }, false), tour(cr, "s", { viewport: { width: 360, height: 640 } }, false), tour(cr, "t", { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1 }, false)]);
  // Signed out, and where to get the app
  for (const [n, b, ua] of [["android", cr, "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Mobile Safari/537.36"], ["iphone", wk, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1"]]) {
    const c = await b.newContext({ ...PHONE, ...(ua && { userAgent: ua }) }), p = await c.newPage(); watch(p, n);
    for (const x of ["login", "get-app"]) await step(`${n} ${x}`, async () => { await p.goto(`${U}/${x}`); await shot(p, `out-${n}-${x}`); });
    await c.close();
  }
  const c = await cr.newContext({ viewport: { width: 1440, height: 900 }, storageState: state }), p = await c.newPage(); watch(p, "computer");
  for (const x of PAGES) await step(`pc ${x}`, async () => { await p.goto(`${U}/app${x}`); await p.locator("main h1").first().waitFor(); await p.waitForLoadState("networkidle"); await p.waitForTimeout(400); await p.screenshot({ path: `shots/pc-${x.slice(1) || "today"}.jpg`, type: "jpeg", quality: 70 }); });
  await p.goto(U + "/get-app"); await p.waitForTimeout(500); await p.screenshot({ path: "shots/pc-get-app.jpg", type: "jpeg", quality: 70 });
}
if (WHAT !== "still") await step("film", async () => {
  // Everything on the page runs at a fifth of its speed while pictures are taken as fast as they come; played back at full speed.
  const S = 0.12, c = await cr.newContext(PHONE); await login(c);
  await c.addInitScript((S) => {
    const m = matchMedia.bind(window); window.matchMedia = (q) => q.includes("display-mode: standalone") ? { ...m("(min-width: 0px)"), matches: true, media: q, addEventListener() {}, removeEventListener() {} } : m(q);
    const raf = requestAnimationFrame.bind(window), st = setTimeout.bind(window), pn = performance.now.bind(performance);
    window.requestAnimationFrame = (f) => raf(() => f(pn() * S)); window.setTimeout = (f, d = 0, ...a) => st(f, d / S, ...a); performance.now = () => pn() * S;
  }, S);
  const p = await c.newPage(); watch(p, "film"); p.setDefaultTimeout(60000);
  const cdp = await c.newCDPSession(p); await cdp.send("Animation.enable"); await cdp.send("Animation.setPlaybackRate", { playbackRate: S });
  const dir = "/tmp/film"; rmSync(dir, { recursive: true, force: true }); mkdirSync(dir); const frames = []; let i = 0;
  cdp.on("Page.screencastFrame", (f) => { const n = `${dir}/${String(i++).padStart(6, "0")}.jpg`; writeFileSync(n, Buffer.from(f.data, "base64")); frames.push([f.metadata.timestamp, n]); cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
  const dot = async (x, y) => p.evaluate(([x, y]) => { const d = document.createElement("div"); d.style.cssText = `position:fixed;left:${x - 22}px;top:${y - 22}px;width:44px;height:44px;border-radius:50%;background:rgba(120,130,135,.45);z-index:999;pointer-events:none`; document.body.append(d); d.animate([{ opacity: 0, transform: "scale(1.3)" }, { opacity: 1, transform: "scale(1)", offset: 0.3 }, { opacity: 0, transform: "scale(.9)" }], { duration: 450 }).onfinish = () => d.remove(); }, [x, y]);
  const tap = async (l) => { try { await l.waitFor(); } catch (e) { await p.screenshot({ path: "shots/film-stuck.png" }); throw e; } const r = await l.boundingBox(); const x = r.x + r.width / 2, y = r.y + r.height / 2; await dot(x, y); await wait(170); await p.touchscreen.tap(x, y); };
  const wait = (ms) => p.waitForTimeout(ms / S);
  const scroll = async (to, ms, sel) => { const n = Math.round(ms / S / 33); await p.evaluate(async ([to, n, sel]) => { const e = sel ? [...document.querySelectorAll(sel)].pop() : document.scrollingElement, a = e.scrollTop; for (let i = 1; i <= n; i++) { const t = i / n, k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; e.scrollTo({ top: a + (to - a) * k, behavior: "instant" }); await new Promise((r) => requestAnimationFrame(r)); await new Promise((r) => requestAnimationFrame(r)); } }, [to, n, sel]); };
  await p.goto("about:blank"); await p.evaluate(() => { document.documentElement.style.background = "#18252b"; });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1688 });
  await wait(250);
  await p.goto(U + "/app", { waitUntil: "commit" }); await wait(3500);
  await scroll(560, 1100); await wait(700); await scroll(0, 700); await wait(300);
  const nav = p.getByRole("navigation", { name: "Main" });
  await tap(nav.getByRole("link", { name: /Receipts/ })); await wait(1200);
  await tap(p.locator("main button").filter({ hasText: "PKR" }).first()); await wait(1500); await scroll(420, 900, "[data-sheet]"); await wait(900);
  await tap(p.getByRole("dialog").getByRole("button", { name: "Close" }).first()); await wait(700);
  await tap(nav.getByRole("link", { name: /Members/ })); await wait(1000); await scroll(420, 700); await wait(150); await scroll(0, 600); await wait(250);
  await tap(p.getByText(late.name).filter({ visible: true }).first()); await wait(1700);
  await tap(p.getByRole("dialog").getByRole("button", { name: "Close" }).first()); await wait(600);
  await tap(p.getByRole("button", { name: "Add something" })); await wait(1000);
  await tap(p.getByRole("button", { name: "Record payment" })); await wait(900);
  await tap(p.getByRole("dialog").getByRole("button").filter({ hasText: "PKR" }).first()); await wait(1300);
  await tap(p.getByRole("dialog").getByRole("button", { name: /^Record/ }).last()); await wait(2000);
  await tap(p.getByRole("dialog").getByRole("button", { name: "Done" })); await wait(700);
  await tap(nav.getByRole("link", { name: /More/ })); await wait(1500);
  await cdp.send("Page.stopScreencast");
  let list = ""; for (let k = 0; k < frames.length; k++) list += `file '${frames[k][1]}'\nduration ${(((frames[k + 1]?.[0] ?? frames[k][0] + 1) - frames[k][0]) * S).toFixed(5)}\n`;
  writeFileSync("/tmp/film.txt", list); notes.film = { frames: frames.length, seconds: (frames.at(-1)[0] - frames[0][0]) * S };
  execSync(`ffmpeg -v error -y -f concat -safe 0 -i /tmp/film.txt -vf "scale=780:1688,fps=60" -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart shots/film.mp4`);
  await c.close();
});
writeFileSync("shots/notes.json", JSON.stringify(notes, null, 1)); console.log(JSON.stringify(notes, null, 1));
await cr.close(); await wk.close();
