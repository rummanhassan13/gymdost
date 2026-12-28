import "server-only";

const inside = /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;

/**
 * The caller's internet address, as the server in front of us saw it. Limits on tries depend on it, so nothing a caller
 * can write themselves counts: every server on the way adds the address it saw to the END of x-forwarded-for, and what
 * stands before that is only a claim. Our own servers' inside addresses are passed over.
 * With a CDN in front, the last address is the CDN's: name the header it sets in CLIENT_IP_HEADER (docs/DEPLOY.md).
 */
export function callerIp(h: Headers): string {
  const set = process.env.CLIENT_IP_HEADER || (process.env.VERCEL ? "x-real-ip" : "");
  const named = set && h.get(set)?.trim();
  if (named) return named;
  const seen = (h.get("x-forwarded-for") ?? "").split(",").map((v) => v.trim().replace(/^::ffff:(?=\d+\.)/i, "")).filter(Boolean);
  return seen.findLast((v) => !inside.test(v)) ?? seen.at(-1) ?? "local";
}
