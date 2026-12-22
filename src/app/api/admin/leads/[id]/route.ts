import { z } from "zod";
import { userRoute } from "@/server/http";
import { setLeadStatus } from "@/server/services/admin";

export const PATCH = userRoute(async (r) => {
  const { status } = await r.body(z.object({ status: z.enum(["new", "contacted", "won", "lost"]) }));
  await setLeadStatus(r.session, r.params.id, status);
}, { admin: true });
