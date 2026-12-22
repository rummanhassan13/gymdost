import { z } from "zod";
import { setTestNow } from "@/server/clock";
import { safeEqual } from "@/server/crypto";
import { env } from "@/server/env";
import { notFound } from "@/server/errors";
import { publicRoute } from "@/server/http";

/** Moves the clock in automated tests. Doesn't exist unless ALLOW_TEST_CLOCK=1. */
export const POST = publicRoute(async (r) => {
  if (!env.testClock || !safeEqual(r.req.headers.get("x-gateway-secret") ?? "", env.gatewaySecret)) throw notFound("Page");
  const { at } = await r.body(z.object({ at: z.iso.datetime({ offset: true }).nullable() }));
  setTestNow(at ? new Date(at) : null);
});
