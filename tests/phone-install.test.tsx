// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GetApp, InstallCard, InstallRow } from "../src/components/phone/install";
import { playOpening } from "../src/components/phone/opening";
import { deviceOf, stepsFor } from "../src/components/phone/which";
import { OFFLINE, workerSource } from "../src/components/phone/worker";
import { afterSignIn } from "../src/lib/after-sign-in";
import { SPLASH } from "../src/lib/phone-app";
import { BASE, Client, newGym } from "./helpers/client";

vi.mock("next/navigation", () => ({ usePathname: () => "/app" }));

const UA = {
  android: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36",
  firefox: "Mozilla/5.0 (Android 16; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0",
  facebook: "Mozilla/5.0 (Linux; Android 16; SM-A155F; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/148.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/540.0.0;]",
  ios27: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1",
  ios26: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  ios18: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iosChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/148.0.0.0 Mobile/15E148 Safari/604.1",
  instagram: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23A341 Instagram 410.0.0.0",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15",
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36",
};
const html = async (path: string, c = new Client()) => (await c.raw("GET", path)).text();
/** One page as the browser gets it, without following a redirect */
const head = (path: string, c: Client) => fetch(BASE() + path, { redirect: "manual", headers: { cookie: [...c.cookies].map(([k, v]) => `${k}=${v}`).join("; ") } });

describe("the manifest", () => {
  it("makes a proper app of the dashboard", async () => {
    const r = await fetch(`${BASE()}/nafaro.webmanifest`), m = await r.json();
    expect(r.headers.get("content-type")).toContain("application/manifest+json");
    expect(m).toMatchObject({ id: "/app", start_url: "/app", scope: "/", display: "standalone", name: "Nafaro", background_color: "#18252b", theme_color: "#18252b", prefer_related_applications: false });
    expect(m.shortcuts.map((s: any) => s.url)).toEqual(["/app/inbox", "/app/members", "/app/renewals"]);
    expect(m.icons.map((i: any) => `${i.purpose} ${i.sizes}`)).toEqual(["any 192x192", "any 512x512", "maskable 192x192", "maskable 512x512"]);
    for (const p of [...m.icons, ...m.screenshots, ...m.shortcuts.flatMap((s: any) => s.icons)]) {
      const pic = await fetch(BASE() + p.src), size = await sharp(await pic.arrayBuffer()).metadata();
      expect(pic.headers.get("content-type"), p.src).toBe(p.type); expect(`${size.width}x${size.height}`, p.src).toBe(p.sizes);
    }
  });
  it("keeps the whole mark inside the part of the icon no phone cuts off", async () => {
    const { data, info } = await sharp("src/components/phone/img/maskable-512.png").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let far = 0;
    for (let i = 0; i < info.width * info.height; i++) if (data[i * info.channels] > 90) far = Math.max(far, Math.hypot((i % info.width) - 255.5, Math.floor(i / info.width) - 255.5));
    expect(far).toBeGreaterThan(100); expect(far).toBeLessThan(512 * 0.4);
  });
  it("is linked from the dashboard, the sign-in pages and /get-app, and nowhere a member or visitor comes", async () => {
    const g = await newGym("Phone App Gym");
    for (const p of ["/login", "/signup", "/forgot", "/link/none", "/get-app"]) expect(await html(p), p).toContain('rel="manifest" href="/nafaro.webmanifest"');
    const app = await html("/app", g.owner);
    expect(app).toContain('rel="manifest" href="/nafaro.webmanifest"');
    expect(app).toContain('name="apple-mobile-web-app-capable" content="yes"'); expect(app).toContain('name="apple-mobile-web-app-status-bar-style" content="black-translucent"');
    expect(app.match(/apple-touch-startup-image/g)!.length).toBeGreaterThanOrEqual(SPLASH.length);
    for (const p of ["/", "/pricing", "/privacy", `/c/${g.slug}`, "/c/none", "/p/none", "/no-gym", "/admin"]) { const t = await html(p, new Client()); if (p !== "/admin") expect(t, p).not.toMatch(/rel="manifest"|nafaro-opening/); }
    expect((await fetch(`${BASE()}/manifest.webmanifest`)).status).toBe(404);
  });
  it("has a plain startup picture in every size it promises, and makes no others", async () => {
    expect(new Set(SPLASH.map((s) => s.media)).size).toBe(SPLASH.length);
    for (const file of [SPLASH[0].file, SPLASH.at(-1)!.file]) {
      const r = await fetch(`${BASE()}/splash/${file}`), pic = sharp(await r.arrayBuffer()), { width, height } = await pic.metadata(), { channels } = await pic.stats();
      expect(r.headers.get("content-type")).toBe("image/png"); expect(`${width}x${height}.png`).toBe(file);
      expect(channels.slice(0, 3).map((c) => [c.min, c.max])).toEqual([[24, 24], [37, 37], [43, 43]]);
    }
    expect((await fetch(`${BASE()}/splash/9999x9999.png`)).status).toBe(404);
  });
});

/* ---------- the service worker ---------- */
type Kept = Map<string, Response>;
function startWorker(net: (r: { url: string }) => Promise<any>) {
  const on: Record<string, (e: any) => void> = {}, stores = new Map<string, Kept>();
  const caches = {
    keys: async () => [...stores.keys()], delete: async (n: string) => stores.delete(n),
    open: async (n: string) => { if (!stores.has(n)) stores.set(n, new Map()); const s = stores.get(n)!; return { match: async (r: any) => s.get(r.url)?.clone(), put: async (r: any, a: Response) => void s.set(r.url, a), keys: async () => [...s.keys()].map((url) => ({ url })), delete: async (r: any) => s.delete(r.url) }; },
  };
  const self = { addEventListener: (n: string, f: any) => { on[n] = f; }, skipWaiting: vi.fn(), clients: { claim: vi.fn(async () => {}) }, registration: { navigationPreload: { enable: vi.fn(async () => {}) } }, caches, fetch: vi.fn(net), Response, location: { origin: "https://nafaro.test" } };
  new Function("self", workerSource())(self);
  /** What the worker answers, or undefined when it leaves the request to the browser */
  const ask = async (url: string, o: { method?: string; mode?: string; headers?: Record<string, string>; preload?: Promise<any> } = {}) => {
    let answer: Promise<Response> | undefined; const later: Promise<unknown>[] = [];
    on.fetch({ request: { url: new URL(url, "https://nafaro.test").href, method: o.method ?? "GET", mode: o.mode ?? "cors", headers: new Headers(o.headers) }, preloadResponse: o.preload ?? Promise.resolve(undefined), respondWith: (p: any) => { answer = Promise.resolve(p); }, waitUntil: (p: any) => later.push(p) });
    const r = await answer; await Promise.all(later);
    return r;
  };
  return { on, self, stores, ask, kept: () => [...stores.values()].flatMap((s) => [...s.keys()].map((u) => new URL(u).pathname)) };
}
const answer = (cache = "public, max-age=31536000, immutable", status = 200) => { const r = new Response(status === 200 ? "file" : null, { status, headers: { "cache-control": cache } }); Object.defineProperty(r, "type", { value: "basic" }); const clone = r.clone.bind(r); r.clone = () => { const c = clone(); Object.defineProperty(c, "type", { value: "basic" }); return c; }; return r; };

describe("the service worker", () => {
  it("is sent so that a new version is always noticed", async () => {
    const r = await fetch(`${BASE()}/sw.js`);
    expect(r.status).toBe(200); expect(r.headers.get("content-type")).toContain("text/javascript"); expect(r.headers.get("cache-control")).toMatch(/no-store/);
    expect(r.headers.get("content-security-policy")).toContain("worker-src 'self'");
    expect(readFileSync("src/components/phone/RegisterWorker.tsx", "utf8")).toContain('{ scope: "/app", updateViaCache: "none" }');
  });
  it("keeps our own program files and nothing else", async () => {
    const w = startWorker(async () => answer());
    // Left to the browser untouched: data, pictures, sending, other sites
    for (const p of ["/api/me", "/api/members", "/api/files/1", "/p/abc", "/apple-icon.png", "/sw.js", "/app/members?_rsc=1", "https://elsewhere.test/_next/static/x.js"]) expect(await w.ask(p), p).toBeUndefined();
    expect(await w.ask("/_next/static/x.js", { method: "POST" })).toBeUndefined();
    expect(await w.ask("/_next/static/media/film.mp4", { headers: { range: "bytes=0-" } })).toBeUndefined();
    // A screen comes from the server and isn't kept
    expect((await w.ask("/app/members", { mode: "navigate" }))!.status).toBe(200);
    expect(w.kept()).toEqual([]);
    for (let i = 0; i < 2; i++) expect(await (await w.ask("/_next/static/chunks/a1.js"))!.text()).toBe("file");
    expect(w.kept()).toEqual(["/_next/static/chunks/a1.js"]); expect(w.self.fetch).toHaveBeenCalledTimes(2);
  });
  it("doesn't keep a file that may change or didn't arrive", async () => {
    for (const bad of [answer("no-cache"), answer(undefined, 404)]) { const w = startWorker(async () => bad); await w.ask("/_next/static/x.js"); expect(w.kept()).toEqual([]); }
  });
  it("throws away what an earlier version kept, and never piles files up", async () => {
    const w = startWorker(async () => answer());
    w.stores.set("nafaro-files-0", new Map()); w.stores.set("other", new Map());
    let done: Promise<unknown>; w.on.activate({ waitUntil: (p: Promise<unknown>) => { done = p; } }); await done!;
    expect([...w.stores.keys()]).toEqual([]); expect(w.self.registration.navigationPreload.enable).toHaveBeenCalled(); expect(w.self.clients.claim).toHaveBeenCalled();
    for (let i = 0; i < 230; i++) await w.ask(`/_next/static/${i}.js`);
    expect(w.kept()).toHaveLength(200); expect(w.kept()).not.toContain("/_next/static/0.js"); expect(w.kept()).toContain("/_next/static/229.js");
  });
  it("shows the No connection page only when nothing answers", async () => {
    const down = startWorker(async () => { throw new TypeError("Failed to fetch"); });
    const r = (await down.ask("/app", { mode: "navigate" }))!, body = await r.text();
    expect(r.status).toBe(503); expect(body).toContain("No connection"); expect(r.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await (await down.ask("/app", { mode: "navigate", preload: Promise.reject(new TypeError()) }))!.text()).toContain("No connection");
    const broken = startWorker(async () => answer("no-store", 500)); expect((await broken.ask("/app", { mode: "navigate" }))!.status).toBe(500);
    const early = answer("no-store"), ready = startWorker(async () => answer()); expect(await ready.ask("/app", { mode: "navigate", preload: Promise.resolve(early) })).toBe(early); expect(ready.self.fetch).not.toHaveBeenCalled();
  });
  it("needs nothing from outside for that page", () => {
    expect(OFFLINE).not.toMatch(/https?:|url\(|@import|<link|<img|src=|href=/);
    expect(OFFLINE).toContain("Try again"); expect(OFFLINE).toContain('addEventListener("online",again)');
  });
});

/* ---------- the opening ---------- */
describe("the opening animation", () => {
  let frames: ((now: number) => void)[], drawn: { t: number; w: number }[];
  const make = vi.fn((w: number) => ({ pop: 2.26, still: 3.08, width: 1759, height: 362, view: () => ({ x: 0, y: 0, z: 0.2 }), draw: (_: unknown, t: number, v: any) => { drawn.push({ t, w: v.z * 1759 }); } })) as any;
  const page = (extra = "") => { document.body.innerHTML = `<div id="nafaro-opening" hidden><div data-back></div><canvas></canvas></div>${extra}`; const box = document.getElementById("nafaro-opening")!; Object.defineProperties(box, { clientWidth: { value: 390 }, clientHeight: { value: 844 } }); return box; };
  const open = (o: { app?: boolean; iphone?: boolean; still?: boolean } = {}) => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone") ? !!o.app : !!o.still })); (navigator as any).standalone = o.iphone;
    playOpening(make, { letters: [], o: "" });
  };
  /** Plays 60 pictures a second until it is over; how long it took */
  const play = (box: HTMLElement) => { let ms = 0; while (!box.hidden && ms < 9000) { const f = frames.shift(); if (!f) break; ms += 1000 / 60; f(ms); } return ms; };
  beforeEach(() => {
    frames = []; drawn = []; make.mockClear(); localStorage.clear(); sessionStorage.clear(); document.documentElement.removeAttribute("data-open");
    vi.stubGlobal("requestAnimationFrame", (f: any) => frames.push(f)); vi.stubGlobal("cancelAnimationFrame", () => {});
    HTMLCanvasElement.prototype.getContext = (() => ({ setTransform() {}, clearRect() {} })) as any;
  });
  afterEach(() => { vi.unstubAllGlobals(); delete (navigator as any).standalone; document.body.innerHTML = ""; });

  it("never plays in a browser tab", () => { const box = page(); open(); expect(box.hidden).toBe(true); expect(make).not.toHaveBeenCalled(); expect(document.documentElement.hasAttribute("data-open")).toBe(true); });
  it("plays each time the installed app is opened, not on a reload in between, and is quicker after the first time", () => {
    let box = page(); open({ app: true }); expect(box.hidden).toBe(false);
    const first = play(box); expect(box.hidden).toBe(true); expect(first).toBeGreaterThan(2400); expect(first).toBeLessThan(3000);
    box = page(); open({ app: true }); expect(box.hidden).toBe(true); expect(make).toHaveBeenCalledTimes(1);
    sessionStorage.clear(); // the app was closed and opened again
    box = page(); open({ app: true }); const next = play(box); expect(box.hidden).toBe(true); expect(next).toBeGreaterThan(1500); expect(next).toBeLessThan(1800);
  });
  it("plays on an iPhone, which says so in its own way", () => { const box = page(); open({ iphone: true }); expect(box.hidden).toBe(false); });
  it("stays away for people who asked for less movement", () => { const box = page(); open({ app: true, still: true }); expect(box.hidden).toBe(true); expect(document.documentElement.hasAttribute("data-open")).toBe(true); });
  it("puts the logo down on the one in the header, and fades where there is none", () => {
    const box = page('<svg data-intro-home></svg>'); document.querySelector("[data-intro-home]")!.getBoundingClientRect = () => ({ left: 16, top: 60, width: 118, height: 24, bottom: 84, right: 134 }) as DOMRect;
    open({ app: true }); play(box); expect(drawn.at(-1)!.w).toBeGreaterThan(117); expect(drawn.at(-1)!.w).toBeLessThan(121); expect(box.querySelector("canvas")!.style.opacity).toBe("");
    sessionStorage.clear(); const other = page(); open({ app: true }); play(other); expect(other.querySelector("canvas")!.style.opacity).toBe("0");
  });
  it("goes away at a tap, and by itself when a picture can't be drawn", () => {
    vi.useFakeTimers();
    try { const box = page(); open({ app: true }); box.dispatchEvent(new Event("pointerdown")); vi.advanceTimersByTime(250); expect(box.hidden).toBe(true); } finally { vi.useRealTimers(); }
    sessionStorage.clear(); const box = page(); make.mockImplementationOnce(() => { throw new Error("no"); }); open({ app: true }); expect(box.hidden).toBe(true); expect(document.documentElement.hasAttribute("data-open")).toBe(true);
  });
  it("runs on the app's pages as plain text, before anything else, with the real logo", async () => {
    const got = await html("/login"), script = got.match(/<script>((?:(?!<\/script>)[\s\S])*?nafaro-opened[\s\S]*?)<\/script>/)?.[1];
    expect(script).toBeTruthy(); expect(got.indexOf('id="nafaro-opening"')).toBeLessThan(got.indexOf("<main"));
    // What the server sent, which in a finished build has been squeezed: it must still stand on its own
    const box = page(), fill = vi.fn(), pen = new Proxy({} as any, { get: (t, k) => (k === "fill" ? fill : k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    HTMLCanvasElement.prototype.getContext = (() => pen) as any; vi.stubGlobal("Path2D", class {});
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone") }));
    new Function(script!)(); expect(box.hidden).toBe(false);
    expect(play(box)).toBeGreaterThan(2400); expect(box.hidden).toBe(true); expect(fill.mock.calls.length).toBeGreaterThan(100);
  });
});

/* ---------- offering it ---------- */
describe("which phone this is", () => {
  it("tells browsers and phones apart", () => {
    const say = (ua: string, touch = 5) => { const d = deviceOf(ua, touch); return `${d.kind} ${d.browser} ${d.safari}`; };
    expect(Object.fromEntries(Object.entries(UA).map(([k, ua]) => [k, say(ua, k === "windows" ? 0 : 5)]))).toEqual({
      android: "android chrome 0", samsung: "android samsung 0", firefox: "android firefox 0", facebook: "android in-app 0", ios27: "iphone safari 27", ios26: "iphone safari 26", ios18: "iphone safari 18",
      iosChrome: "iphone chrome 0", instagram: "iphone in-app 0", mac: "ipad safari 27", windows: "computer other 0",
    });
    expect(say(UA.mac, 0)).toBe("computer other 0");
  });
  it("gives the steps of that very phone", () => {
    const first = (ua: string) => stepsFor(deviceOf(ua, 5)).steps[0].text, all = (ua: string) => stepsFor(deviceOf(ua, 5)).steps.map((s) => s.text).join("\n");
    expect(first(UA.ios27)).toMatch(/left end of the address bar/); expect(first(UA.ios26)).toMatch(/three dots at the right end/); expect(first(UA.ios18)).toMatch(/Share.*at the bottom/); expect(first(UA.mac)).toMatch(/Share.*at the top/);
    expect(all(UA.ios27)).toContain("**Open as Web App** switched on"); expect(all(UA.ios18)).not.toContain("Open as Web App");
    for (const ua of [UA.ios27, UA.ios26, UA.ios18, UA.iosChrome, UA.mac]) expect(all(ua)).toContain("**Add to Home Screen**");
    expect(all(UA.facebook)).toContain("Open in Chrome"); expect(all(UA.instagram)).toContain("Open in Safari");
  });
});

describe("offering the app", () => {
  const on = (ua: string, o: { app?: boolean; touch?: number; related?: unknown[] } = {}) => {
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), {})); // a copy to change
    Object.defineProperties(window.navigator, { userAgent: { value: ua, configurable: true }, maxTouchPoints: { value: o.touch ?? 5, configurable: true }, getInstalledRelatedApps: { value: o.related ? async () => o.related : undefined, configurable: true } });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("standalone") ? !!o.app : q.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
  };
  const offer = (outcome = "accepted") => { const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: vi.fn(async () => {}), userChoice: Promise.resolve({ outcome }) }); act(() => { window.dispatchEvent(e); }); return e; };
  beforeEach(() => { localStorage.clear(); if (window.nafaroInstall) Object.assign(window.nafaroInstall, { offer: null, done: false }); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("uses Chrome's own question on Android, and stops offering once it is installed", async () => {
    on(UA.android); render(<InstallCard />); const e = offer(); expect(e.defaultPrevented).toBe(true);
    await userEvent.click(screen.getByRole("button", { name: "Install the app" })); expect(e.prompt).toHaveBeenCalledOnce(); expect(screen.queryByRole("dialog")).toBeNull();
    act(() => { window.dispatchEvent(new Event("appinstalled")); }); expect(screen.queryByRole("button")).toBeNull();
  });
  it("shows Chrome's menu when Chrome hasn't offered yet", async () => {
    on(UA.android); render(<InstallRow />); await userEvent.click(screen.getByRole("button", { name: /Install the app/ }));
    expect(within(screen.getByRole("dialog", { name: "Put Nafaro on your phone" })).getByText("Add to home screen")).toBeTruthy();
  });
  it("shows an iPhone's steps in a sheet", async () => {
    on(UA.ios27); render(<InstallCard />); await userEvent.click(screen.getByRole("button", { name: "Show me how" }));
    const d = within(screen.getByRole("dialog")); expect(d.getAllByRole("listitem")).toHaveLength(5); expect(d.getByText("Open as Web App")).toBeTruthy(); expect(d.getByText(/sign in once more/)).toBeTruthy();
  });
  it("helps people out of Instagram first", async () => {
    on(UA.instagram); render(<InstallRow />); await userEvent.click(screen.getByRole("button", { name: /Install the app/ }));
    expect(screen.getByText(/open inside another app/)).toBeTruthy(); expect(screen.getByRole("button", { name: "Copy the address" })).toBeTruthy();
  });
  it("says nothing in the app itself or on a computer", () => {
    on(UA.android, { app: true }); const a = render(<><InstallRow /><InstallCard /></>); expect(a.container.textContent).toBe(""); a.unmount();
    on(UA.windows, { touch: 0 }); const b = render(<><InstallRow /><InstallCard /></>); expect(b.container.textContent).toBe("");
  });
  it("knows when Chrome already has it", async () => {
    on(UA.android, { related: [{ platform: "webapp" }] }); render(<><InstallRow /><InstallCard /></>);
    expect(await screen.findByText("Nafaro is on this phone")).toBeTruthy(); expect(screen.queryByRole("button")).toBeNull();
  });
  it("stays away for two weeks after Not now", async () => {
    on(UA.ios26); const a = render(<InstallCard />); await userEvent.click(screen.getByRole("button", { name: "Not now" })); expect(screen.queryByRole("button")).toBeNull(); a.unmount();
    expect(render(<InstallCard />).container.textContent).toBe(""); cleanup();
    localStorage.setItem("nafaro-install-later", String(Date.now() - 15 * 86_400_000)); render(<InstallCard />); expect(screen.getByRole("button", { name: "Not now" })).toBeTruthy();
  });
  it("shows a code to scan on a computer and the phone's own way on a phone", async () => {
    on(UA.windows, { touch: 0 }); const a = render(<GetApp qr="<svg></svg>" />); expect(screen.getByRole("img", { name: /QR code/ })).toBeTruthy(); a.unmount();
    on(UA.android); render(<GetApp qr="" />); expect(screen.getAllByRole("listitem").length).toBeGreaterThan(2); const e = offer("dismissed");
    await userEvent.click(screen.getByRole("button", { name: "Install the app" })); expect(e.prompt).toHaveBeenCalled(); await waitFor(() => expect(screen.getAllByRole("listitem").length).toBeGreaterThan(2));
  });
});

describe("/get-app and signing in", () => {
  it("has a page with a code for its own address, kept out of search", async () => {
    const page = await html("/get-app"); expect(page).toMatch(/name="robots" content="noindex/); expect(page).toContain("Your gym, in your pocket."); expect(page).toContain("beforeinstallprompt");
    for (const p of ["/", "/pricing"]) expect(await html(p), p).not.toContain('href="/get-app"');
  });
  it("sends people who are signed in straight on, and only inside the app", async () => {
    const g = await newGym("Signed In Gym");
    const to = async (path: string) => { const r = await head(path, g.owner); return [r.status, new URL(r.headers.get("location") ?? "/none", BASE()).pathname]; };
    expect(await to("/login")).toEqual([307, "/app"]); expect(await to("/login?next=/app/members")).toEqual([307, "/app/members"]);
    for (const bad of ["https://evil.test", "//evil.test", "/api/export", "/admin"]) expect(await to(`/login?next=${encodeURIComponent(bad)}`), bad).toEqual([307, "/app"]);
    expect((await head("/login", new Client())).status).toBe(200);
  });
  it("lets somebody whose access was taken away use another account", async () => {
    const g = await newGym("Left Gym"), desk = await g.staff("receptionist"), [s] = (await g.owner.ok("GET", "/api/staff")).filter((x: any) => x.role === "receptionist");
    await g.owner.ok("PATCH", `/api/staff/${s.id}`, { active: false });
    expect((await head("/login", desk)).status).toBe(200);
  });
  it("chooses where to go", () => {
    expect(afterSignIn(null, false)).toBe("/app"); expect(afterSignIn(null, true)).toBe("/admin"); expect(afterSignIn("/admin/leads", true)).toBe("/admin/leads"); expect(afterSignIn("/app/x?y=//z", false)).toBe("/app");
  });
});
