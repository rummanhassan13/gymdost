import { z } from "zod";
import { gymRoute } from "@/server/http";
import { addReminders, remindNow } from "@/server/services/messages";

const template = z.enum(["before", "today", "overdue"]);
/** Adds reminders to the list, or (with `shown`) records one that was just opened in WhatsApp straight from the preview. */
export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.union([
    z.object({ memberId: z.uuid(), template, shown: z.string().max(64) }).strict(),
    z.object({ memberIds: z.array(z.uuid()).min(1).max(2000), template: template.nullish() }).strict(),
  ]));
  return "shown" in b ? remindNow(c, b.memberId, b.template, b.shown) : addReminders(c, b.memberIds, b.template ?? null);
});
