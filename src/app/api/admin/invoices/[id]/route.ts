import { z } from "zod";
import { text, userRoute } from "@/server/http";
import { actOnInvoice } from "@/server/services/admin";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("paid"), ref: text(80).nullish(), note: text(300).default("") }),
  z.object({ action: z.enum(["send_back", "void"]), reason: z.string().trim().min(5, "write a few words").max(300) }),
]);
export const POST = userRoute(async (r) => { await actOnInvoice(r.session, r.params.id, await r.body(Body)); }, { admin: true });
