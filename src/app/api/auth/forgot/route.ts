import { z } from "zod";
import { clientIp, rateLimit } from "@/server/auth";
import { publicRoute } from "@/server/http";
import { requestReset } from "@/server/services/accounts";

export const POST = publicRoute(async (r) => {
  const { identifier } = await r.body(z.object({ identifier: z.string().min(3).max(200) }));
  await rateLimit(`forgot-ip:${await clientIp()}`, 20, 3600);
  await rateLimit(`forgot:${identifier.trim().toLowerCase()}`, 3, 3600);
  await requestReset(identifier);
});
