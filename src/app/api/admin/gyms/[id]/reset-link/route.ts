import { z } from "zod";
import { userRoute } from "@/server/http";
import { ownerResetLink } from "@/server/services/admin";

export const POST = userRoute(async (r) => {
  const b = await r.body(z.object({ staffId: z.uuid(), reason: z.string().trim().min(5, "write how you checked who they are").max(300) }));
  return ownerResetLink(r.session, r.params.id, b.staffId, b.reason);
}, { admin: true });
