import { z } from "zod";
import { checkPasswordRules, rateLimit, startSession } from "@/server/auth";
import { checkPassword, hashPassword } from "@/server/crypto";
import { withSystem } from "@/server/db";
import { AppError } from "@/server/errors";
import { userRoute } from "@/server/http";
import { cancelResetLinks } from "@/server/services/accounts";

export const POST = userRoute(async (r) => {
  const b = await r.body(z.object({ current: z.string().max(200), next: z.string().max(200) }));
  await rateLimit(`pw:${r.session.userId}`, 8, 900);
  const [u] = await withSystem((tx) => tx`select password_hash from users where id = ${r.session.userId}`);
  if (!(await checkPassword(b.current, u.passwordHash))) throw new AppError("bad_login", "Your current password isn't right.", 401);
  checkPasswordRules(b.next);
  const hash = await hashPassword(b.next);
  await withSystem(async (tx) => {
    await tx`update users set password_hash = ${hash} where id = ${r.session.userId}`;
    await cancelResetLinks(tx, r.session.userId);
    await tx`delete from sessions where user_id = ${r.session.userId}`; // every other device is signed out
    await startSession(tx, r.session.userId, { gymId: r.session.gymId, app: r.session.isApp && !r.session.isPlatformAdmin });
  });
});
