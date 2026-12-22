import { z } from "zod";
import { ROLES } from "@/lib/types";
import { rateLimit } from "@/server/auth";
import { withSystem } from "@/server/db";
import { gymRoute, text } from "@/server/http";
import { inviteStaff } from "@/server/services/accounts";

/** Everyone on the team can see names and roles (payments and trainers refer to them). Sign-in details are for the owner. */
export const GET = gymRoute(["owner", "manager", "receptionist", "trainer"], async (c) => {
  if (c.role !== "owner") return c.tx`select id, name, role, active from staff where joined_at is not null order by created_at`;
  return withSystem((tx) => tx`
    select s.id, s.user_id, s.name, s.role, s.phone, s.email, s.active, s.joined_at is not null as joined, s.joined_at is not null and u.totp_enabled as two_step,
      (select max(last_seen_at) from sessions x where x.user_id = s.user_id and x.gym_id = s.gym_id) as last_active
    from staff s join users u on u.id = s.user_id where s.gym_id = ${c.gymId} order by s.created_at`);
});
export const POST = gymRoute(["owner"], async (c) => {
  const b = await c.body(z.object({ name: text(120, 2), phone: text(30).nullish(), email: z.union([z.literal(""), z.email()]).nullish(), role: z.enum(ROLES) }));
  await rateLimit(`invite:${c.gymId}`, 30, 3600);
  return inviteStaff({ userId: c.userId, gymId: c.gymId, actor: c.actor }, { name: b.name, phone: b.phone || null, email: b.email || null, role: b.role });
});
