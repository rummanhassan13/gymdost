import { withSystem } from "@/server/db";
import { userRoute } from "@/server/http";

export const GET = userRoute(({ session }) => withSystem((tx) => tx`
  select id, ip, user_agent, created_at, last_seen_at, id = ${session.id} as current from sessions
  where user_id = ${session.userId} and expires_at > now() and not mfa_pending order by last_seen_at desc`));
/** Signs out every other device. */
export const DELETE = userRoute(async ({ session }) => { await withSystem((tx) => tx`delete from sessions where user_id = ${session.userId} and id <> ${session.id}`); });
