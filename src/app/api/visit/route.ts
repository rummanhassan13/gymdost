import { z } from "zod";
import { clientIp, getSession, rateLimit } from "@/server/auth";
import { AppError } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { countView, Visit } from "@/server/visits";

/** A page of the website was opened. Counts it, and answers the same whatever happens: a visitor never sees anything of this. */
export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({ page: z.string().max(40), arrived: z.boolean(), visit: Visit }));
  // Generous, because a whole mobile network can share one address
  try { await rateLimit(`visit:${await clientIp()}`, 600, 3600); } catch (e) { if (e instanceof AppError) return; throw e; }
  if ((await getSession())?.isPlatformAdmin) return; // our own look at the website isn't a visitor
  await countView(b, r.req.headers.get("user-agent") ?? "");
});
