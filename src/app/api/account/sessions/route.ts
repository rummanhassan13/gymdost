import { stillSignedIn } from "@/server/auth";
import { withSystem } from "@/server/db";
import { userRoute } from "@/server/http";

export const GET = userRoute(({ session }) => withSystem((tx) => tx`
  select s.id, s.ip, s.user_agent, s.is_app as app, s.created_at, s.last_seen_at, s.id = ${session.id} as current from sessions s join users u on u.id = s.user_id
  where s.user_id = ${session.userId} and ${stillSignedIn(tx)} and not s.mfa_pending order by current desc, s.last_seen_at desc`));
/** Signs out every other device. */
export const DELETE = userRoute(async ({ session }) => { await withSystem((tx) => tx`delete from sessions where user_id = ${session.userId} and id <> ${session.id}`); });
