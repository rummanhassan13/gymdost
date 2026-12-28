import { z } from "zod";
import { gymRoute } from "@/server/http";
import { attendanceDay, deskCheckIn } from "@/server/services/checkins";

export const GET = gymRoute(["owner", "manager", "receptionist", "trainer"], (c) =>
  attendanceDay(c, { date: c.query.get("date") ?? undefined, show: c.query.get("show") === "blocked" ? "blocked" : "all", limit: Number(c.query.get("limit")) || 0 }));
/** Front desk: staff check somebody in. */
export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => deskCheckIn(c, (await c.body(z.object({ memberId: z.uuid() }).strict())).memberId));
