import { z } from "zod";
import { clientIp, rateLimit } from "@/server/auth";
import { publicRoute, text } from "@/server/http";
import { signUp } from "@/server/services/accounts";

export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({
    name: text(120, 2), gymName: text(80, 2), area: text(80), city: text(60), phone: text(30, 7),
    email: z.union([z.literal(""), z.email().max(200)]).nullish(), password: z.string().max(200),
    acceptTerms: z.literal(true, { error: "Please accept the terms to continue." }),
  }));
  await rateLimit(`signup:${await clientIp()}`, 10, 3600);
  return signUp({ ...b, email: b.email || null });
});
