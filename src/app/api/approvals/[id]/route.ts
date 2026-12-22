import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { decide } from "@/server/services/approvals";

export const POST = gymRoute(["owner", "manager"], async (c) => {
  const b = await c.body(z.object({ decision: z.enum(["approve", "reject"]), note: text(300).default("") }));
  return decide(c, c.params.id, b.decision, b.note);
});
