import { z } from "zod";
import { userRoute } from "@/server/http";
import { startVisit } from "@/server/services/admin";

/** Starts a read-only look inside a gym. The owner sees it in Settings. */
export const POST = userRoute(async (r) => {
  const { reason } = await r.body(z.object({ reason: z.string().trim().min(5, "write a few words").max(300) }));
  await startVisit(r.session, r.params.id, reason);
}, { admin: true });
