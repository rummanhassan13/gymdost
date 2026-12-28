import { after } from "next/server";
import { z } from "zod";
import { clientIp, parseIdentifier, rateLimit } from "@/server/auth";
import { logError } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { requestReset } from "@/server/services/accounts";
import { emailReady } from "@/server/services/email";

export const POST = publicRoute(async (r) => {
  const { identifier } = await r.body(z.object({ identifier: z.string().min(3).max(200) }));
  await rateLimit(`forgot-ip:${await clientIp()}`, 20, 3600);
  // The same person however they write their number. Looking them up and sending the email comes after the answer, so neither its speed nor a failing email tells who has an account.
  const id = parseIdentifier(identifier);
  await rateLimit(`forgot:${id ? Object.values(id)[0] : identifier.trim().toLowerCase()}`, 3, 3600);
  after(() => requestReset(identifier).catch((e) => logError("[forgot]", e)));
  return { email: emailReady() };
});
