import { cookies } from "next/headers";
import { z } from "zod";
import { clientIp } from "@/server/auth";
import { env } from "@/server/env";
import { publicRoute } from "@/server/http";
import { entranceCheckIn, entranceCookie, readVisitor } from "@/server/services/checkins";

const Body = z.object({ slug: z.string().max(60), k: z.string().max(100), phone: z.string().max(30).optional(), code: z.string().max(12).optional() }).strict();
const Forget = z.object({ slug: z.string().max(60), k: z.string().max(100) }).strict();

/** A member checks in from their own phone with the printed code. */
export const POST = publicRoute(async (r) => {
  const b = await r.body(Body);
  const jar = await cookies();
  const { result, cookie } = await entranceCheckIn({
    slug: b.slug, token: b.k, ip: await clientIp(), who: b.phone !== undefined || b.code !== undefined ? { phone: b.phone ?? "", code: b.code ?? "" } : undefined,
    remembered: (gymId) => readVisitor(jar.get(entranceCookie.name(gymId))?.value, gymId),
  });
  if (cookie) jar.set(cookie.name, cookie.value, { httpOnly: true, sameSite: "lax", secure: env.secureCookies, path: "/", maxAge: entranceCookie.days * 86400 });
  return result;
});
/** "This isn't me": forgets the member on this phone. */
export const DELETE = publicRoute(async (r) => {
  await r.body(Forget);
  const jar = await cookies();
  for (const c of jar.getAll()) if (c.name.startsWith("gd_visit_")) jar.delete({ name: c.name, path: "/", secure: env.secureCookies });
});
