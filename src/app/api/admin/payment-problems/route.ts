import { z } from "zod";
import { userRoute } from "@/server/http";
import { resolveProblem } from "@/server/services/admin";

/** Marks an online payment that didn't fit an invoice as dealt with (refunded or matched by hand). */
export const POST = userRoute(async (r) => {
  const b = await r.body(z.object({ provider: z.string().max(40), eventId: z.string().max(200), note: z.string().trim().min(5, "write what you did").max(300) }));
  await resolveProblem(r.session, b.provider, b.eventId, b.note);
}, { admin: true });
