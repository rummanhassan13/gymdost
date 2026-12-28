import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const key = (purpose: string) => Buffer.from(hkdfSync("sha256", env.appSecret, "gymdost", purpose, 32));

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
/** The key that replaces this one. Always the same for the same key; only we can work it out. */
export const nextToken = (token: string) => createHmac("sha256", key("session:next")).update(token).digest("base64url");
export const sha256 = (v: string | Buffer | Uint8Array) => createHash("sha256").update(v).digest("hex");

export function safeEqual(a: string, b: string) {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

/* ---------- passwords ---------- */
const N = 2 ** 15, R = 8, P = 1;
const derive = (pw: string, salt: Buffer, n = N, r = R, p = P) =>
  new Promise<Buffer>((ok, no) => scrypt(pw.normalize("NFKC"), salt, 32, { N: n, r, p, maxmem: 128 * n * r * 2 }, (e, k) => (e ? no(e) : ok(k))));

export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${(await derive(pw, salt)).toString("base64")}`;
}
export async function checkPassword(pw: string, stored: string | null) {
  // Do the same work when there is no account, so timing doesn't reveal who has one.
  const s = stored ?? `scrypt$${N}$${R}$${P}$${Buffer.alloc(16).toString("base64")}$${Buffer.alloc(32).toString("base64")}`;
  const [, n, r, p, salt, hash] = s.split("$");
  const k = await derive(pw, Buffer.from(salt, "base64"), +n, +r, +p);
  return timingSafeEqual(k, Buffer.from(hash, "base64")) && stored !== null;
}

/* ---------- stored secrets ---------- */
export function encrypt(text: string, purpose: string) {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key("enc:" + purpose), iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString("base64url")}`;
}
export function decrypt(blob: string, purpose: string) {
  const b = Buffer.from(blob.slice(3), "base64url");
  const d = createDecipheriv("aes-256-gcm", key("enc:" + purpose), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}

/* ---------- signed links ---------- */
/** Signs a small JSON payload for use in a link. `exp` is in seconds. */
export function signToken(payload: Record<string, unknown>, purpose: string, ttlSeconds: number) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString("base64url");
  return `${body}.${createHmac("sha256", key("sig:" + purpose)).update(body).digest("base64url")}`;
}
export function readToken<T>(token: string, purpose: string): T | null {
  const [body, sig] = token.split(".");
  if (!body || !sig || !safeEqual(sig, createHmac("sha256", key("sig:" + purpose)).update(body).digest("base64url"))) return null;
  const p = JSON.parse(Buffer.from(body, "base64url").toString());
  return p.exp > Date.now() / 1000 ? (p as T) : null;
}

/** A short permanent link code for one record: the id plus a signature. 43 characters. */
export function idCode(id: string, purpose: string) {
  const raw = Buffer.from(id.replace(/-/g, ""), "hex");
  return Buffer.concat([raw, createHmac("sha256", key("id:" + purpose)).update(raw).digest().subarray(0, 16)]).toString("base64url");
}
export function readIdCode(code: string, purpose: string): string | null {
  const b = Buffer.from(code, "base64url");
  if (b.length !== 32) return null;
  const h = b.subarray(0, 16).toString("hex");
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  return safeEqual(idCode(id, purpose), code) ? id : null;
}

/* ---------- 2-step codes (RFC 6238) ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newTotpSecret() {
  return [...randomBytes(32)].map((b) => B32[b & 31]).join("");
}
function b32decode(s: string) {
  let bits = "";
  for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, "0");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
}
export function totpAt(secret: string, step: number) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac("sha1", b32decode(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
/** Returns the matching time step, or null. Each step works once (pass the last used one). */
export function checkTotp(secret: string, code: string, lastStep: number, at = Date.now()) {
  const step = Math.floor(at / 30_000);
  for (const s of [step, step - 1, step + 1]) if (s > lastStep && safeEqual(totpAt(secret, s), code)) return s;
  return null;
}
