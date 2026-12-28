import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { rejectInboxItem } from "@/server/services/inbox";

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const { reason } = await c.body(z.object({ reason: text(200, 3) }).strict());
  await rejectInboxItem(c, c.params.id, reason);
});
