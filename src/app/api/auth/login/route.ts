import { z } from "zod";
import { signIn } from "@/server/auth";
import { publicRoute } from "@/server/http";

export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({ identifier: z.string().min(3).max(200), password: z.string().min(1).max(200) }));
  return signIn(b.identifier, b.password);
});
