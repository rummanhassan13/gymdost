import { z } from "zod";
import { gymRoute } from "@/server/http";
import { claimMessage, markNotOnWhatsApp, openMessage, releaseMessage, skipMessage, undoMessage } from "@/server/services/messages";

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.discriminatedUnion("action", [
    z.object({ action: z.literal("open"), shown: z.string().max(64) }),
    z.object({ action: z.enum(["claim", "release", "skip", "failed", "undo"]) }),
  ]));
  const id = c.params.id;
  switch (b.action) {
    case "open": return openMessage(c, id, b.shown);
    case "claim": return claimMessage(c, id);
    case "release": return releaseMessage(c, id);
    case "skip": return skipMessage(c, id);
    case "failed": return markNotOnWhatsApp(c, id);
    case "undo": return undoMessage(c, id);
  }
});
