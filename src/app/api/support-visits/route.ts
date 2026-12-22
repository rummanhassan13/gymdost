import type { SupportVisit } from "@/lib/admin-types";
import { gymRoute } from "@/server/http";

/** Every time GymDost's team looked inside this gym, and why. */
export const GET = gymRoute(["owner"], async (c) => (await c.tx`
  select id, admin_name, reason, started_at, expires_at, ended_at from support_access order by started_at desc limit 50`) as unknown as SupportVisit[]);
