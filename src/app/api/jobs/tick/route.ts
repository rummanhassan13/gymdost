import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { publicRoute, type Req } from "@/server/http";
import { tick } from "@/server/jobs";

export const maxDuration = 60;

/** The clock. The Cloudflare gateway sends x-gateway-secret; Vercel Cron sends CRON_SECRET as a bearer token. */
async function run(r: Req) {
  const bearer = r.req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const okGateway = safeEqual(r.req.headers.get("x-gateway-secret") ?? "", env.gatewaySecret);
  const okCron = !!process.env.CRON_SECRET && safeEqual(bearer, process.env.CRON_SECRET);
  if (!okGateway && !okCron) throw new AppError("not_found", "Not found", 404);
  return tick(r.query.get("job") ?? undefined);
}
export const GET = publicRoute(run);
export const POST = publicRoute(run);
