import "server-only";
import { type ZodType, z } from "zod";
import { isIsoDate, todayIn } from "@/lib/dates";
import type { Role } from "@/lib/types";
import { getSession, type Session } from "./auth";
import { readBody } from "./body";
import { now } from "./clock";
import { withGym, withSystem, type Tx } from "./db";
import { env } from "./env";
import { AppError, forbidden, logError } from "./errors";

type Params = Record<string, string>;
type RouteArgs = { params: Promise<any> };

export interface Req {
  req: Request;
  params: Params;
  query: URLSearchParams;
  body: <T>(schema: ZodType<T>) => Promise<T>;
}
export interface GymCtx extends Req {
  tx: Tx;
  gymId: string;
  userId: string;
  staffId: string | null;
  role: Role | "support";
  /** Name written into payments and the audit trail. */
  actor: string;
  timezone: string;
  today: string;
  session: Session;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function parse(req: Request, args: RouteArgs, max?: number): Promise<Req> {
  const params = (await args.params) as Params;
  if (params?.id !== undefined && !UUID.test(params.id)) throw new AppError("not_found", "Not found", 404);
  return {
    req,
    params,
    query: new URL(req.url).searchParams,
    body: async (schema) => {
      let raw: unknown;
      const sent = await readBody(req, max);
      try { raw = JSON.parse(sent.toString("utf8") || "{}", (_, v) => (typeof v === "string" ? v.replaceAll("\0", "") : v)); /* Postgres can't store that character */ } catch { throw new AppError("bad_request", "The request couldn't be read."); }
      const r = schema.safeParse(raw);
      if (!r.success) {
        const i = r.error.issues[0];
        throw new AppError("invalid", i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message, 422, r.error.issues.map((x) => ({ path: x.path.join("."), message: x.message })));
      }
      return r.data;
    },
  };
}

/** Browsers send Origin on every write, so a page on another site can't act as a signed-in person. */
function checkOrigin(req: Request) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  if (!origin) return; // not a browser; the SameSite cookie rule still applies
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (origin !== env.appUrl && (URL.parse(origin)?.host ?? "") !== host) throw new AppError("bad_origin", "This request came from another site.", 403);
}

/** Answers are about one gym or one person: no browser or server in between keeps a copy. */
const NO_STORE = { "cache-control": "no-store" };
export function toResponse(e: unknown): Response {
  if (e instanceof AppError) return Response.json({ error: { code: e.code, message: e.message, data: e.data } }, { status: e.status, headers: NO_STORE });
  const pg = e as { code?: string; message?: string };
  if (pg?.code === "42501") return toResponse(forbidden());
  if (pg?.code === "40001" || pg?.code === "40P01") return toResponse(new AppError("busy", "Someone else changed this at the same moment. Try again.", 409));
  logError("[api]", e);
  return Response.json({ error: { code: "server_error", message: "Something went wrong on our side. Try again in a minute." } }, { status: 500, headers: NO_STORE });
}
const send = (v: unknown) => (v instanceof Response ? v : Response.json(v === undefined ? { ok: true } : v, { headers: NO_STORE }));

/** A route anyone may call. */
export const publicRoute = (fn: (r: Req) => Promise<unknown>) => async (req: Request, args: RouteArgs) => {
  try {
    checkOrigin(req);
    return send(await fn(await parse(req, args)));
  } catch (e) { return toResponse(e); }
};

/** A route for any signed-in person, with no gym attached (own account, admin area). */
export const userRoute = (fn: (r: Req & { session: Session }) => Promise<unknown>, opts: { admin?: boolean } = {}) => async (req: Request, args: RouteArgs) => {
  try {
    checkOrigin(req);
    const session = await getSession();
    if (!session) throw new AppError("signed_out", "Please sign in.", 401);
    if (opts.admin && !session.isPlatformAdmin) throw new AppError("not_found", "Not found", 404);
    if (opts.admin && !session.totpEnabled && process.env.ADMIN_2STEP_OPTIONAL !== "1") throw new AppError("mfa_required", "Turn on 2-step login for this account before using the admin area.", 403);
    return send(await fn({ ...(await parse(req, args)), session }));
  } catch (e) { return toResponse(e); }
};

/**
 * A route inside one gym. Runs in one database transaction, as the signed-in person: the
 * database applies the gym and role limits, and `roles` gives a clear message before that.
 * What was sent is read completely before the transaction opens: there are only a few database connections, and
 * a handful of slow phones would otherwise hold them all. Routes that take more than ordinary JSON say so in `maxBody`.
 */
export const gymRoute = (roles: Role[], fn: (c: GymCtx) => Promise<unknown>, opts: { whenLocked?: boolean; maxBody?: number; tooBig?: string } = {}) => async (req: Request, args: RouteArgs) => {
  try {
    checkOrigin(req);
    const session = await getSession();
    if (!session) throw new AppError("signed_out", "Please sign in.", 401);
    const g = await gymAccess(session);
    const read = req.method === "GET";
    if (g.role === "support" ? !read : !roles.includes(g.role)) throw forbidden(g.role === "support" ? "Support visits can look but not change anything." : undefined);
    if (!read && !opts.whenLocked && g.locked) throw new AppError("subscription", g.locked, 402);
    const base = await parse(read ? req : new Request(req.url, { method: req.method, headers: req.headers, body: new Uint8Array(await readBody(req, opts.maxBody, opts.tooBig)) }), args, opts.maxBody);
    const out = await withGym({ userId: session.userId, gymId: g.gymId }, (tx) =>
      fn({ ...base, tx, session, gymId: g.gymId, userId: session.userId, staffId: g.staffId, role: g.role, actor: g.role === "support" ? `${session.name} (Nafaro support)` : g.staffName ?? session.name, timezone: g.timezone, today: todayIn(g.timezone, now()) }));
    return send(out);
  } catch (e) { return toResponse(e); }
};

export interface GymAccess { gymId: string; staffId: string | null; staffName: string | null; role: Role | "support"; timezone: string; locked: string | null }

/** Which gym this session is in, and with which role. */
export async function gymAccess(session: Session): Promise<GymAccess> {
  if (!session.gymId) throw new AppError("no_gym", "This account isn't in a gym yet.", 403);
  const [r] = await withSystem((tx) => tx`
    select g.id, g.timezone, g.suspended, g.approval, s.id as staff_id, s.name as staff_name, s.role,
      exists (select 1 from support_access a where a.gym_id = g.id and a.admin_user_id = ${session.userId} and a.ended_at is null and a.expires_at > now()) as visiting,
      b.status as sub
    from gyms g left join staff s on s.gym_id = g.id and s.user_id = ${session.userId} and s.active
    left join subscriptions b on b.gym_id = g.id
    where g.id = ${session.gymId}`);
  const role = r?.role ?? (session.isPlatformAdmin && r?.visiting ? "support" : null);
  if (!role) throw new AppError("no_gym", "You no longer have access to this gym.", 403);
  // The database refuses too (my_role in 0013); this says why.
  if (r.approval !== "open") throw new AppError("not_activated", r.approval === "declined" ? "Nafaro hasn't opened this account. Write to us if you think that's a mistake." : "This account is waiting for Nafaro to activate it.", 403);
  const locked = r.suspended
    ? "Nafaro has paused this gym. You can still see and export everything. Contact us to sort it out."
    : r.sub === "suspended" || r.sub === "cancelled"
    ? "This gym's Nafaro plan has ended. You can still see and export everything. The owner can pay under Billing to start again."
    : null;
  return { gymId: r.id, staffId: r.staffId, staffName: r.staffName, role, timezone: r.timezone, locked };
}

/** For server pages: null when signed out or without a gym. */
export async function pageAccess() {
  const session = await getSession();
  if (!session) return null;
  try { return { session, access: await gymAccess(session) }; } catch { return { session, access: null }; }
}

export const text = (max: number, min = 0) => z.string().trim().min(min, min ? "is required" : undefined).max(max);
export const isoDate = z.string().refine(isIsoDate, "use a real date like 2026-12-31");
