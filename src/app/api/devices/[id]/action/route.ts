import { z } from "zod";
import { gymRoute } from "@/server/http";
import { deviceAction } from "@/server/services/devices";

export const POST = gymRoute(["owner", "manager"], async (c) => deviceAction(c, c.params.id, (await c.body(z.object({ action: z.enum(["confirm", "sync", "newKey", "dismiss", "remove"]) }).strict())).action));
