/**
 * The gateway between door machines and the app. Machines speak plain HTTP; the app only takes HTTPS.
 * It passes on /iclock/* (and /d/KEY/iclock/*) with a shared secret, and starts the app's clock every few minutes.
 * It keeps nothing.
 */
export interface Env { APP_URL: string; GATEWAY_SECRET: string }
type Later = { waitUntil(p: Promise<unknown>): void };

const MAX_BODY = 4_000_000;
/** Scan photos, fingerprints and faces: the app doesn't want them, so they never leave this machine. "OK" stops the resending. */
const UNWANTED = /^(attphoto|biodata|biophoto|userpic|fingertmp|face|facev7|fvein|errorlog|workcode)$/i;
const PATH = /^(\/d\/[0-9]{1,20})?\/iclock\/(cdata|getrequest|devicecmd|ping|registry|push|querydata|exchange|edata)(\.aspx)?$/i;

const say = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "content-length": String(new TextEncoder().encode(body).length) } });

/** Machines the app just refused. Remembering them briefly keeps a wrong or hostile one from using up the app's quota. */
const refused = new Map<string, number>();
const REFUSED_FOR = 60_000;

export async function handle(req: Request, env: Env, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/{2,}/g, "/"); // an address typed with a slash at the end gives //iclock
  const m = PATH.exec(path);
  const serial = url.searchParams.get("SN") ?? url.searchParams.get("sn") ?? "";
  if (!m || !/^[A-Za-z0-9_-]{4,40}$/.test(serial)) return say("Not found", 404);
  if (req.method !== "GET" && req.method !== "POST") return say("Not allowed", 405);

  const who = `${m[1] ?? ""}|${serial}|${req.headers.get("cf-connecting-ip") ?? ""}`;
  const until = refused.get(who);
  if (until && until > now) return say("REFUSED", 403);
  if (until) refused.delete(who);
  if (req.method === "POST" && UNWANTED.test(url.searchParams.get("table") ?? "")) return say("OK");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return say("TOO LARGE", 413);

  const body = req.method === "POST" ? await req.arrayBuffer() : undefined;
  if (body && body.byteLength > MAX_BODY) return say("TOO LARGE", 413);
  let res: Response;
  try {
    // Only headers we choose go on: a caller can't send its own secret or address through us.
    res = await fetcher(`${env.APP_URL.replace(/\/$/, "")}${path}${url.search}`, {
      method: req.method, body, redirect: "manual",
      headers: { "x-gateway-secret": env.GATEWAY_SECRET, "x-device-ip": req.headers.get("cf-connecting-ip") ?? "", "content-type": "text/plain", "user-agent": "gymdost-gateway" },
    });
  } catch {
    return say("TRY LATER", 503); // the machine keeps its scans and tries again
  }
  if (res.status >= 300 && res.status < 400) return say("TRY LATER", 503); // APP_URL is wrong; never send a machine elsewhere
  if (res.status === 403) {
    if (refused.size > 5000) refused.clear();
    refused.set(who, now + REFUSED_FOR);
  }
  return say(await res.text(), res.status);
}

export async function clock(env: Env, fetcher: typeof fetch = fetch) {
  const res = await fetcher(`${env.APP_URL.replace(/\/$/, "")}/api/jobs/tick`, { method: "POST", headers: { "x-gateway-secret": env.GATEWAY_SECRET, "user-agent": "gymdost-gateway" } });
  if (!res.ok) throw new Error(`The app's clock answered ${res.status}`); // shows as a failed run in Cloudflare
}

export default {
  fetch: (req: Request, env: Env) => handle(req, env),
  scheduled: (_: unknown, env: Env, ctx: Later) => ctx.waitUntil(clock(env)),
};
