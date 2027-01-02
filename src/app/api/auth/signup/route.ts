import { z } from "zod";
import { after } from "next/server";
import { visitLine } from "@/lib/leads";
import { clientIp, rateLimit } from "@/server/auth";
import { publicRoute, text } from "@/server/http";
import { signUp } from "@/server/services/accounts";
import { tellTeamOfSignUp } from "@/server/services/leads";
import { Visit } from "@/server/visits";

export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({
    name: text(120, 2), gymName: text(80, 2), area: text(80), city: text(60), phone: text(30, 7),
    email: z.union([z.literal(""), z.email().max(200)]).nullish(), password: z.string().max(200),
    visit: Visit.optional().catch(undefined), acceptTerms: z.literal(true, { error: "Please accept the terms to continue." }),
  }));
  await rateLimit(`signup:${await clientIp()}`, 10, 3600);
  const sent = { ...b, email: b.email || null, source: b.visit ? visitLine({ ...b.visit, page: b.visit.page === "/signup" ? "" : b.visit.page }) : "" };
  const gym = await signUp(sent);
  after(() => tellTeamOfSignUp(sent)); // the list in the admin area is what counts; nobody waits for the email
  return gym;
});
