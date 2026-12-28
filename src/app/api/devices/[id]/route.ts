import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { changeDevice } from "@/server/services/devices";

const Changes = z.object({
  name: text(40, 1), pauseMethod: z.enum(["group", "authorize", "delete"]), pauseGroup: z.int().min(2, "group 1 is the group that gets in").max(99),
  active: z.boolean(), keyRequired: z.boolean(), lockIp: z.boolean(),
}).partial().strict();
export const PATCH = gymRoute(["owner", "manager"], async (c) => changeDevice(c, c.params.id, await c.body(Changes)));
