import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { cancelPlan } from "@/server/services/billing";

export const POST = gymRoute(["owner"], async (c) => {
  const { reason } = await c.body(z.object({ reason: text(500).default("") }));
  await cancelPlan(c.gymId, c, reason);
}, { whenLocked: true });
