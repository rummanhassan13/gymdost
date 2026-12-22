import { z } from "zod";
import { INBOX_METHODS } from "@/lib/inbox";
import { gymRoute } from "@/server/http";
import { getInboxItem, updateInboxItem } from "@/server/services/inbox";

export const GET = gymRoute(["owner", "manager", "receptionist"], (c) => getInboxItem(c.tx, c.gymId, c.params.id));

/** Corrects what was read, or picks the member. */
export const PATCH = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({
    memberId: z.uuid(), amount: z.int("Enter the amount in whole rupees").min(1).max(10_000_000).nullable(), method: z.enum(INBOX_METHODS).nullable(),
    txnId: z.string().trim().max(60).nullable(), paidOn: z.iso.datetime({ offset: true }).nullable(),
  }).partial().strict());
  return updateInboxItem(c, c.params.id, b);
});
