import { z } from "zod";
import { gymRoute } from "@/server/http";
import { staffLink } from "@/server/services/accounts";

export const POST = gymRoute(["owner"], async (c) => {
  const b = await c.body(z.object({ resetTwoStep: z.boolean().default(false) }));
  return staffLink({ userId: c.userId, gymId: c.gymId, actor: c.actor }, c.params.id, b.resetTwoStep);
});
