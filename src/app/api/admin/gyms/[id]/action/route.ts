import { z } from "zod";
import { text, userRoute } from "@/server/http";
import { actOnGym } from "@/server/services/admin";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("extend_trial"), days: z.int().min(1).max(60), reason: text(300).default("") }),
  z.object({ action: z.enum(["pause", "reopen"]), reason: z.string().trim().min(5, "write a few words").max(300) }),
]);
export const POST = userRoute(async (r) => { await actOnGym(r.session, r.params.id, await r.body(Body)); }, { admin: true });
