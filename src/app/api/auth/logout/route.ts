import { endSession } from "@/server/auth";
import { publicRoute } from "@/server/http";

/**
 * Also empties what the browser kept of this site, on browsers that know the header (they only listen to it over https).
 * Not "storage": nothing private is kept there (rule 9), and it would take the app's offline worker and its settings away.
 */
export const POST = publicRoute(async () => {
  await endSession();
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store", "clear-site-data": '"cache"' } });
});
