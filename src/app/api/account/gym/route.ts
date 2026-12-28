import { z } from "zod";
import { withSystem } from "@/server/db";
import { AppError } from "@/server/errors";
import { userRoute } from "@/server/http";

/** Switches between gyms this person works in. */
export const POST = userRoute(async (r) => {
  const { gymId } = await r.body(z.object({ gymId: z.uuid() }));
  await withSystem(async (tx) => {
    const [s] = await tx`select 1 from staff where user_id = ${r.session.userId} and gym_id = ${gymId} and active`;
    if (!s) throw new AppError("not_found", "Gym not found", 404);
    await tx`update sessions set gym_id = ${gymId} where id = ${r.session.id}`;
  });
});
