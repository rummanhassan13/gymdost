import { z } from "zod";
import { can } from "@/lib/types";
import { AppError } from "@/server/errors";
import { gymRoute, text } from "@/server/http";
import { archive, extend, freeze, getMember, openDoorFor24h, restore, unfreeze } from "@/server/services/members";

const DO = { freeze: "freeze a membership", extend: "extend a membership", override: "open the door for someone", unfreeze: "end a freeze", archive: "mark someone as left", restore: "bring someone back" };

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(z.object({ action: z.enum(["freeze", "unfreeze", "extend", "override", "archive", "restore"]), days: z.number().int().optional(), reason: text(300).default("") }));
  const id = c.params.id;
  if (!can(c.role, "override")) {
    // Not a dead end: the screen turns this code into "Ask the owner or manager".
    if (b.action === "freeze" || b.action === "extend" || b.action === "override")
      throw new AppError("needs_approval", `Only the owner or manager can ${DO[b.action]}. You can ask them from here.`, 403, { kind: b.action, payload: b.days ? { days: b.days } : {} });
    throw new AppError("forbidden", `Only the owner or manager can ${DO[b.action]}.`, 403);
  }
  if (b.action === "freeze") await freeze(c, id, b.days ?? 0, b.reason);
  else if (b.action === "unfreeze") await unfreeze(c, id);
  else if (b.action === "extend") await extend(c, id, b.days ?? 0, b.reason);
  else if (b.action === "override") await openDoorFor24h(c, id, b.reason);
  else if (b.action === "archive") await archive(c, id, b.reason);
  else await restore(c, id);
  return getMember(c.tx, id);
});
