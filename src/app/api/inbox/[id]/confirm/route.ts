import { z } from "zod";
import { INBOX_METHODS } from "@/lib/inbox";
import { gymRoute, text } from "@/server/http";
import { confirmInboxItem } from "@/server/services/inbox";

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({
    memberId: z.uuid("Pick the member first"), amount: z.int("Enter the amount in whole rupees").min(1).max(10_000_000), method: z.enum(INBOX_METHODS), txnId: z.string().trim().min(1, "Enter the transaction ID").max(60),
    paidOn: z.iso.datetime({ offset: true }).nullish(), acceptShort: z.boolean().optional(), acceptReason: text(200).optional(),
    /** Warnings the person had on screen. A new one stops the confirm until they have seen it. */
    seen: z.array(z.string().max(40)).max(30).default([]),
  }).strict());
  return confirmInboxItem(c, c.params.id, b);
});
