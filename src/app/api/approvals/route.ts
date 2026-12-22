import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { listApprovals, requestApproval } from "@/server/services/approvals";

export const GET = gymRoute(["owner", "manager", "receptionist"], async (c) => listApprovals(c.tx));

/** { memberId, kind, payload: { days } or { amount, method, ref }, reason } */
export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({
    memberId: z.uuid(),
    kind: z.enum(["freeze", "extend", "override", "accept_short"]),
    payload: z.object({ days: z.number().int().optional(), amount: z.number().int().max(10_000_000).optional(), method: z.enum(["cash", "raast", "wallet", "bank", "card"]).optional(), ref: text(80).optional() }).default({}),
    reason: text(300),
  }));
  return requestApproval(c, b);
});
