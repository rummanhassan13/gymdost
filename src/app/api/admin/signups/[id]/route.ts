import { after } from "next/server";
import { z } from "zod";
import { logError } from "@/server/errors";
import { text, userRoute } from "@/server/http";
import { activateGym, declineGym } from "@/server/services/admin";
import { sendEmail } from "@/server/services/email";

/** Activates a new gym, or turns it down. */
export const POST = userRoute(async (r) => {
  const b = await r.body(z.discriminatedUnion("action", [z.object({ action: z.literal("activate") }), z.object({ action: z.literal("decline"), reason: text(300, 5) })]));
  if (b.action === "decline") return declineGym(r.session, r.params.id, b.reason);
  const { mail } = await activateGym(r.session, r.params.id);
  if (mail) after(() => sendEmail(mail).catch((e) => logError("[activation email]", e))); // the gym is open either way
}, { admin: true });
