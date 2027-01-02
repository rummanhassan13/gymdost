import "server-only";
import { cookies, headers } from "next/headers";
import { normalisePhone } from "@/lib/format";
import { checkPassword, checkTotp, decrypt, nextToken, randomToken, sha256 } from "./crypto";
import { withSystem, type Tx } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { callerIp } from "./ip";

const SESSION_DAYS = 30;
const IDLE_DAYS = 14;
/** The installed phone app: signed in as long as it is opened now and then, and never longer than this after signing in. */
const APP_DAYS = 365;
const APP_IDLE_DAYS = 60;
const MFA_MINUTES = 10;
/** How long a replaced key still works: long enough for requests that were already on their way. */
const OLD_KEY_SECONDS = 120;
const cookieName = () => (env.secureCookies ? "__Host-gd_session" : "gd_session");

export interface Session {
  id: string;
  userId: string;
  gymId: string | null;
  mfaPending: boolean;
  /** Signed in on the installed phone app, which stays signed in longer. */
  isApp: boolean;
  name: string;
  email: string | null;
  phone: string | null;
  isPlatformAdmin: boolean;
  totpEnabled: boolean;
}

/* ---------- limits ---------- */
/** Counts one attempt; throws once `max` attempts are used up inside the window. Shared by all servers. */
export async function rateLimit(key: string, max: number, windowSeconds: number) {
  const [r] = await withSystem((tx) => tx`
    insert into rate_limits as l (key, count, resets_at) values (${sha256(key)}, 1, now() + make_interval(secs => ${windowSeconds}))
    on conflict (key) do update set
      count = case when l.resets_at < now() then 1 else l.count + 1 end,
      resets_at = case when l.resets_at < now() then excluded.resets_at else l.resets_at end
    returning count, ceil(extract(epoch from resets_at - now()))::int as wait`);
  if (r.count > max) throw new AppError("rate_limited", `Too many tries. Wait ${Math.max(1, Math.ceil(r.wait / 60))} min and try again.`, 429);
}
export const clientIp = async () => callerIp(await headers());

/* ---------- sessions ---------- */
export async function startSession(tx: Tx, userId: string, opts: { mfaPending?: boolean; gymId?: string | null; app?: boolean } = {}) {
  const token = randomToken();
  const h = await headers();
  let gymId = opts.gymId ?? null;
  if (!gymId) {
    const [s] = await tx`select f.gym_id from staff f join gyms g on g.id = f.gym_id where f.user_id = ${userId} and f.active order by (g.approval = 'open') desc, f.created_at limit 1`;
    gymId = s?.gymId ?? null;
  }
  const app = !!opts.app && !opts.mfaPending;
  const seconds = opts.mfaPending ? MFA_MINUTES * 60 : (app ? APP_DAYS : SESSION_DAYS) * 86400;
  await tx`insert into sessions (token_hash, user_id, gym_id, mfa_pending, is_app, ip, user_agent, expires_at)
    values (${sha256(token)}, ${userId}, ${gymId}, ${!!opts.mfaPending}, ${app}, ${await clientIp()}, ${(h.get("user-agent") ?? "").slice(0, 300)}, now() + make_interval(secs => ${seconds}))`;
  await setCookie(token, seconds);
}
const setCookie = async (token: string, maxAge: number) =>
  void (await cookies()).set(cookieName(), token, { httpOnly: true, sameSite: "lax", secure: env.secureCookies, path: "/", maxAge });

/**
 * Whether a sign-in still counts (`s` is the session, `u` its person). A platform admin never gets the app's long life, also not
 * on a phone that had it before they became one. This is the only place that says how long a sign-in lasts.
 */
export const stillSignedIn = (tx: Tx) => tx`(s.expires_at > now() and not u.disabled and case when s.is_app and not u.is_platform_admin
  then s.last_seen_at > now() - make_interval(days => ${APP_IDLE_DAYS})
  else s.last_seen_at > now() - make_interval(days => ${IDLE_DAYS}) and s.created_at > now() - make_interval(days => ${SESSION_DAYS}) end)`;
/** The session a key opens: its own, the one waiting to be used for the first time, or the one just replaced. */
const openedBy = (tx: Tx, hash: string) => tx`(s.token_hash = ${hash} or s.next_token_hash = ${hash} or (s.old_token_hash = ${hash} and s.old_token_until > now()))`;

export async function getSession(opts: { allowMfaPending?: boolean } = {}): Promise<Session | null> {
  const token = (await cookies()).get(cookieName())?.value;
  if (!token) return null;
  const hash = sha256(token);
  return withSystem(async (tx) => {
    const [r] = await tx`
      select s.id, s.user_id, s.gym_id, s.mfa_pending, s.is_app, coalesce(s.next_token_hash = ${hash}, false) as first_use, s.last_seen_at < now() - interval '10 minutes' as stale,
             u.name, u.email, u.phone, u.is_platform_admin, u.totp_enabled
      from sessions s join users u on u.id = s.user_id
      where ${openedBy(tx, hash)} and ${stillSignedIn(tx)}`;
    if (!r || (r.mfaPending && !opts.allowMfaPending)) return null;
    const { firstUse, stale, ...s } = r;
    if (firstUse) {
      // The phone has the new key, so from here on this is the app's sign-in. The year counts from signing in, not from today.
      await tx`update sessions set token_hash = next_token_hash, old_token_hash = token_hash, old_token_until = now() + make_interval(secs => ${OLD_KEY_SECONDS}), next_token_hash = null,
        is_app = true, expires_at = created_at + make_interval(days => ${APP_DAYS}), last_seen_at = now(),
        ip = ${await clientIp()}, user_agent = ${((await headers()).get("user-agent") ?? "").slice(0, 300)} where id = ${s.id} and next_token_hash = ${hash}`;
      s.isApp = true;
    } else if (stale) await tx`update sessions set last_seen_at = now() where id = ${s.id}`;
    return s as unknown as Session;
  });
}

/**
 * The installed app asks for this once each time it opens. The answer carries a new key for the phone to keep; the session
 * becomes the app's the first time that key is used (getSession). A copy of the old key, made while this was an ordinary
 * browser, therefore stops working soon after. The server can't tell a phone from something that copied its key, so only a
 * sign-in of the last day, made with the password, can get the long life: an older one keeps the browser's limits until the
 * next time the person signs in. The new key follows from the old one, so two windows that ask at the same moment are given
 * the same key, and asking again after a lost answer is harmless.
 */
export async function keepSignedIn(s: Session): Promise<boolean> {
  if (s.isPlatformAdmin || s.mfaPending) return false;
  if (s.isApp) return true;
  await rateLimit(`app-session:${s.userId}`, 30, 3600);
  const token = (await cookies()).get(cookieName())!.value, next = nextToken(token);
  const [r] = await withSystem((tx) => tx`
    update sessions set next_token_hash = ${sha256(next)} where id = ${s.id} and token_hash = ${sha256(token)} and not is_app and not mfa_pending and created_at > now() - interval '1 day'
    returning floor(extract(epoch from created_at + make_interval(days => ${APP_DAYS}) - now()))::int as seconds`);
  if (r) await setCookie(next, r.seconds);
  return !!r;
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(cookieName())?.value;
  if (token) await withSystem((tx) => tx`delete from sessions s where ${openedBy(tx, sha256(token))}`);
  jar.delete({ name: cookieName(), path: "/", secure: env.secureCookies });
}

/* ---------- signing in ---------- */
/** People type an email or a mobile number. */
export function parseIdentifier(raw: string): { email: string } | { phone: string } | null {
  const v = raw.trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { email: v };
  const phone = normalisePhone(v);
  return phone ? { phone } : null;
}
export const findUser = async (tx: Tx, id: { email: string } | { phone: string }) =>
  (await tx`select * from users where ${"email" in id ? tx`email = ${id.email}` : tx`phone = ${id.phone}`}`)[0];

export async function signIn(identifier: string, password: string) {
  const id = parseIdentifier(identifier);
  const who = id ? Object.values(id)[0] : identifier.trim().toLowerCase();
  const ip = await clientIp();
  await rateLimit(`login-ip:${ip}`, 60, 900);
  // Few tries from one place, more in total: one stranger can't lock the owner out, and many together still can't go on guessing.
  await rateLimit(`login:${who}:${ip}`, 8, 900);
  await rateLimit(`login:${who}`, 40, 900);
  const user = id ? await withSystem((tx) => findUser(tx, id)) : undefined;
  const ok = await checkPassword(password, user?.passwordHash ?? null);
  if (!ok || !user || user.disabled) throw new AppError("bad_login", "That phone/email and password don't match.", 401);
  await withSystem(async (tx) => {
    await tx`delete from rate_limits where key in (${sha256(`login:${who}`)}, ${sha256(`login:${who}:${ip}`)})`;
    await startSession(tx, user.id, { mfaPending: user.totpEnabled });
  });
  return { mfa: user.totpEnabled as boolean, admin: user.isPlatformAdmin as boolean };
}

/** Second step: a 6-digit code from an authenticator app, or a one-time recovery code. */
export async function finishMfa(code: string) {
  const s = await getSession({ allowMfaPending: true });
  if (!s?.mfaPending) throw new AppError("signed_out", "Please sign in again.", 401);
  await rateLimit(`mfa:${s.userId}`, 8, 900);
  await withSystem(async (tx) => {
    const [u] = await tx`select * from users where id = ${s.userId} for update`;
    await verifySecondStep(tx, u, code);
    await tx`delete from sessions where id = ${s.id}`;
    await startSession(tx, s.userId, { gymId: s.gymId });
    await tx`delete from rate_limits where key = ${sha256(`mfa:${s.userId}`)}`;
  });
  return { admin: s.isPlatformAdmin };
}
export async function verifySecondStep(tx: Tx, u: Record<string, any>, raw: string) {
  const code = raw.replace(/\s|-/g, "").toLowerCase();
  if (/^\d{6}$/.test(code)) {
    const step = checkTotp(decrypt(u.totpSecret, "totp"), code, u.totpLastStep);
    if (step) return void (await tx`update users set totp_last_step = ${step} where id = ${u.id}`);
  } else if (u.recoveryCodes.includes(sha256(code))) {
    return void (await tx`update users set recovery_codes = array_remove(recovery_codes, ${sha256(code)}) where id = ${u.id}`);
  }
  throw new AppError("bad_code", "That code isn't right. Check the clock on your phone and try the newest code.", 401);
}

export function checkPasswordRules(pw: string) {
  if (pw.length < 8) throw new AppError("weak_password", "Use at least 8 characters.");
  if (pw.length > 200) throw new AppError("weak_password", "That password is too long.");
  if (/^(\d+|(.)\2+|password.*|qwerty.*|12345.*)$/i.test(pw)) throw new AppError("weak_password", "That password is too easy to guess. Mix words and numbers.");
}
