import { z } from "zod";
import { rateLimit, verifySecondStep } from "@/server/auth";
import { checkPassword, decrypt, encrypt, newTotpSecret, randomToken, sha256 } from "@/server/crypto";
import { withSystem } from "@/server/db";
import { AppError } from "@/server/errors";
import { userRoute } from "@/server/http";

/** Step 1: a new secret to scan. Nothing changes until the first code is confirmed. */
export const POST = userRoute(async (r) => {
  const { password } = await r.body(z.object({ password: z.string().max(200) }));
  await rateLimit(`pw:${r.session.userId}`, 8, 900);
  const [u] = await withSystem((tx) => tx`select * from users where id = ${r.session.userId}`);
  if (!(await checkPassword(password, u.passwordHash))) throw new AppError("bad_login", "That password isn't right.", 401);
  if (u.totpEnabled) throw new AppError("already_on", "2-step login is already on.");
  const secret = newTotpSecret();
  await withSystem((tx) => tx`update users set totp_secret = ${encrypt(secret, "totp")}, totp_last_step = 0 where id = ${u.id}`);
  return { secret, uri: `otpauth://totp/Nafaro:${encodeURIComponent(u.email ?? u.phone)}?secret=${secret}&issuer=Nafaro` };
});
/** Step 2: the first code turns it on and returns one-time recovery codes. */
export const PATCH = userRoute(async (r) => {
  const { code } = await r.body(z.object({ code: z.string().regex(/^\s*\d{3}\s*\d{3}\s*$/, "enter the 6 digits") }));
  await rateLimit(`mfa:${r.session.userId}`, 8, 900);
  return withSystem(async (tx) => {
    const [u] = await tx`select * from users where id = ${r.session.userId} for update`;
    if (!u.totpSecret || u.totpEnabled) throw new AppError("start_again", "Start the setup again.");
    void decrypt(u.totpSecret, "totp");
    await verifySecondStep(tx, u, code);
    const codes = Array.from({ length: 8 }, () => randomToken(8).replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 8).padEnd(8, "7"));
    await tx`update users set totp_enabled = true, recovery_codes = ${codes.map((c) => sha256(c))} where id = ${u.id}`;
    await tx`delete from sessions where user_id = ${u.id} and id <> ${r.session.id}`; // whoever was in with the password alone has to show a code now
    return { recoveryCodes: codes };
  });
});
/** Turning it off needs the password and a current code. */
export const PUT = userRoute(async (r) => {
  const b = await r.body(z.object({ password: z.string().max(200), code: z.string().max(40) }));
  await rateLimit(`mfa:${r.session.userId}`, 8, 900);
  await withSystem(async (tx) => {
    const [u] = await tx`select * from users where id = ${r.session.userId} for update`;
    if (!u.totpEnabled) return;
    if (!(await checkPassword(b.password, u.passwordHash))) throw new AppError("bad_login", "That password isn't right.", 401);
    await verifySecondStep(tx, u, b.code);
    await tx`update users set totp_enabled = false, totp_secret = null, recovery_codes = '{}' where id = ${u.id}`;
  });
});
