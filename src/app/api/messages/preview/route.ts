import { z } from "zod";
import { gymRoute } from "@/server/http";
import { previewReminders } from "@/server/services/messages";

/** What each of these members would get, and who is left out and why. Changes nothing. */
export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({ memberIds: z.array(z.uuid()).min(1).max(2000), template: z.enum(["before", "today", "overdue"]).nullish() }));
  return previewReminders(c, b.memberIds, b.template ?? null);
});
