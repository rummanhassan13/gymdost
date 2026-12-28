import { z } from "zod";
import { clientIp, rateLimit } from "@/server/auth";
import { publicRoute } from "@/server/http";
import { readLink, useLink as consumeLink } from "@/server/services/accounts";

const token = z.string().min(20).max(100);
export const GET = publicRoute(async (r) => {
  await rateLimit(`link:${await clientIp()}`, 60, 900);
  const t = await readLink(r.query.get("token") ?? "");
  return { kind: t.kind, name: t.name, hasPassword: t.hasPassword, gym: t.gym, role: t.role };
});
export const POST = publicRoute(async (r) => {
  await rateLimit(`link:${await clientIp()}`, 60, 900);
  const b = await r.body(z.object({ token, password: z.string().max(200) }));
  return consumeLink(b.token, b.password);
});
