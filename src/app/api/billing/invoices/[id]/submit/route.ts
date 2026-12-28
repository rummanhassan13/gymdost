import { z } from "zod";
import { rateLimit } from "@/server/auth";
import { gymRoute, text } from "@/server/http";
import { submitTransfer } from "@/server/services/billing";

/** The owner enters the transaction ID of a transfer they made. */
export const POST = gymRoute(["owner"], async (c) => {
  const b = await c.body(z.object({ ref: text(80, 1), method: z.enum(["bank", "raast"]) }));
  await rateLimit(`invoice-ref:${c.gymId}`, 20, 3600);
  await submitTransfer(c.gymId, c, c.params.id, b);
}, { whenLocked: true });
