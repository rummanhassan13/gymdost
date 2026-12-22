import { z } from "zod";
import { gymRoute } from "@/server/http";
import { requestPlan } from "@/server/services/billing";

export const POST = gymRoute(["owner"], async (c) => {
  const { plan } = await c.body(z.object({ plan: z.enum(["starter", "standard"]) }));
  await requestPlan(c.gymId, c, plan);
}, { whenLocked: true });
