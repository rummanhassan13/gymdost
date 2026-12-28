import { withSystem } from "@/server/db";
import { publicRoute } from "@/server/http";

/** For uptime checks and hosting: is the app up and can it reach its database? */
export const GET = publicRoute(async () => {
  await withSystem((tx) => tx`select 1`);
  return process.env.BUILD_VERSION ? { ok: true, version: process.env.BUILD_VERSION } : { ok: true };
});
