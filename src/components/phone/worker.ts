import { BOWL, BOWL_WIDTH, DOT } from "../logo-shapes";

/**
 * The small program that stays on the phone beside the app (a service worker). It does two things only:
 *  - keeps our own program files (/_next/static: scripts, styles, letters, icons). Their names change with their contents, so
 *    a kept file can never be an old one;
 *  - shows its own "No connection" page when a screen can't be fetched.
 * It never keeps a page, an answer from /api or a receipt picture: those always come from the server.
 *
 * Both parts are sent as text by src/app/sw.js, so `worker` may not use anything from outside itself.
 */
export function worker(self: any, offline: string, headers: Record<string, string>) {
  const KEEP = "nafaro-files-1", MOST = 200;

  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (e: any) => e.waitUntil((async () => {
    for (const name of await self.caches.keys()) if (name !== KEEP) await self.caches.delete(name);
    // The browser asks for the page while this program is still waking up, so opening the app isn't slower because of it.
    await self.registration.navigationPreload?.enable();
    await self.clients.claim();
  })()));

  const page = async (e: any) => {
    try { return (await e.preloadResponse) || (await self.fetch(e.request)); } catch { return new self.Response(offline, { status: 503, headers }); }
  };
  const store = async (request: Request, answer: Response) => {
    try {
      const files = await self.caches.open(KEEP);
      await files.put(request, answer);
      const all = await files.keys(); // oldest first
      for (const old of all.slice(0, Math.max(0, all.length - MOST))) await files.delete(old);
    } catch { /* no room: it works without */ }
  };
  const file = async (e: any) => {
    const kept = await self.caches.open(KEEP).then((c: Cache) => c.match(e.request)).catch(() => null);
    if (kept) return kept;
    const answer: Response = await self.fetch(e.request);
    // "immutable" is Next's own mark for files that never change under one name
    if (answer.status === 200 && answer.type === "basic" && !answer.redirected && /immutable/.test(answer.headers.get("cache-control") ?? "")) e.waitUntil(store(e.request, answer.clone()));
    return answer;
  };
  self.addEventListener("fetch", (e: any) => {
    const { method, mode, url, headers: asked } = e.request, { origin, pathname } = new URL(url);
    if (method !== "GET") return;
    if (mode === "navigate") e.respondWith(page(e));
    else if (origin === self.location.origin && pathname.startsWith("/_next/static/") && !asked.has("range")) e.respondWith(file(e));
  });
}

/** Everything the page needs is in it, because nothing else can be fetched when it shows. It looks for the connection by itself. */
export const OFFLINE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>No connection | Nafaro</title>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#18252b">
<style>
html{background:#18252b;color:#fff;font:400 17px/1.45 "IBM Plex Sans",system-ui,-apple-system,Roboto,sans-serif;-webkit-text-size-adjust:100%}
body{margin:0;min-height:100vh;min-height:100dvh;box-sizing:border-box;display:flex;flex-direction:column;padding:calc(28px + env(safe-area-inset-top)) 24px calc(24px + env(safe-area-inset-bottom))}
main{margin:auto 0;max-width:420px;width:100%;align-self:center}
svg{display:block;margin-bottom:28px}
circle{animation:look 1.6s ease-in-out infinite}
@keyframes look{50%{opacity:.25}}
h1{margin:0;font-size:34px;line-height:1.05;letter-spacing:-.03em;font-weight:800}
h1 span{color:#f2a900}
p{margin:12px 0 0;color:rgba(255,255,255,.72)}
button{appearance:none;border:0;width:100%;max-width:420px;align-self:center;height:56px;border-radius:14px;background:#f2a900;color:#18252b;font:inherit;font-weight:600}
button:active{opacity:.85}
button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@media (prefers-reduced-motion:reduce){circle{animation:none}}
</style></head><body>
<main><svg width="76" height="58" viewBox="227.3 344.9 798.8 604.3" aria-hidden="true"><path d="${BOWL}" fill="none" stroke="#fff" stroke-width="${BOWL_WIDTH}" stroke-linecap="round"/><circle cx="${DOT.x}" cy="${DOT.y}" r="${DOT.r}" fill="#f2a900"/></svg>
<h1>No connection<span aria-hidden="true">.</span></h1><p>Check your Wi-Fi or mobile data. Nafaro opens again by itself as soon as you're back online.</p></main>
<button type="button">Try again</button>
<script>
(function(){
  var again=function(){location.reload()};
  document.querySelector("button").onclick=again;
  addEventListener("online",again);
  setInterval(function(){if(document.visibilityState==="visible")fetch("/sw.js",{method:"HEAD",cache:"no-store"}).then(function(r){if(r.ok)again()},function(){})},8000);
})();
</script></body></html>`;

/** The offline page is made on the phone, so the server's headers aren't on it: this gives it the tightest rules it can live with. */
export const OFFLINE_HEADERS = {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};

export const workerSource = () => `(${worker})(self,${JSON.stringify(OFFLINE)},${JSON.stringify(OFFLINE_HEADERS)});`;
