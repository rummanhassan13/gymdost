import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { reversePayment } from "@/server/services/payments";

export const POST = gymRoute(["owner"], async (c) => {
  const { reason } = await c.body(z.object({ reason: text(300) }));
  return reversePayment(c, c.params.id, reason);
});
