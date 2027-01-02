import { z } from "zod";
import { withSystem } from "@/server/db";
import { AppError } from "@/server/errors";
import { userRoute } from "@/server/http";

/** Switches between gyms this person works in. */
export const POST = userRoute(async (r) => {
  const { gymId } = await r.body(z.object({ gymId: z.uuid() }));
  await withSystem(async (tx) => {
    const [s] = await tx`select 1 from staff s join gyms g on g.id = s.gym_id and g.approval = 'open' where s.user_id = ${r.session.userId} and s.gym_id = ${gymId} and s.active`;
    if (!s) throw new AppError("not_found", "Gym not found", 404);
    await tx`update sessions set gym_id = ${gymId} where id = ${r.session.id}`;
  });
});
