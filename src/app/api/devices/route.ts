import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { addDevice, listDevices } from "@/server/services/devices";

export const GET = gymRoute(["owner", "manager", "receptionist"], (c) => listDevices(c));
export const POST = gymRoute(["owner", "manager"], async (c) => addDevice(c, await c.body(z.object({ serial: text(60, 4), name: text(40).default("Door") }).strict())));
