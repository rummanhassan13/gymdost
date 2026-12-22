import { z } from "zod";
import { INBOX_METHODS } from "@/lib/inbox";
import { can } from "@/lib/types";
import { AppError } from "@/server/errors";
import { gymRoute, text } from "@/server/http";
import { confirmInboxItem } from "@/server/services/inbox";

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({
    memberId: z.uuid("Pick the member first"), amount: z.int("Enter the amount in whole rupees").min(1).max(10_000_000), method: z.enum(INBOX_METHODS), txnId: z.string().trim().min(1, "Enter the transaction ID").max(60),
    paidOn: z.iso.datetime({ offset: true }).nullish(), acceptShort: z.boolean().optional(), acceptReason: text(200).optional(),
    /** Warnings the person had on screen. A new one stops the confirm until they have seen it. */
    seen: z.array(z.string().max(40)).max(30).default([]),
  }).strict());
  if (b.acceptShort && can(c.role, "override") && (b.acceptReason ?? "").length < 3) throw new AppError("reason", "Give a reason for accepting less than the fee.");
  return confirmInboxItem(c, c.params.id, b);
});
