import { z } from "zod";
import { normalisePhone } from "@/lib/format";
import { clientIp, rateLimit } from "@/server/auth";
import { withSystem } from "@/server/db";
import { AppError } from "@/server/errors";
import { publicRoute, text } from "@/server/http";

/** The contact form on the website. `website` is a hidden box: people leave it empty, form-filling bots don't. */
export const POST = publicRoute(async (r) => {
  const b = await r.body(z.object({ name: text(120, 2), gym: text(120, 1), phone: text(30, 1), city: text(80).default(""), note: text(1000).default(""), website: z.string().max(2000).default("") }));
  await rateLimit(`lead-ip:${await clientIp()}`, 10, 3600);
  if (b.website) return; // say thanks, save nothing
  const phone = normalisePhone(b.phone);
  if (!phone) throw new AppError("bad_phone", "Enter a Pakistani mobile number, like 0300 1234567.");
  await withSystem(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`lead:${phone}`}))`;
    // Someone who presses twice, or corrects a mistake, stays one lead
    const again = await tx`update leads set name = ${b.name}, gym = ${b.gym}, city = ${b.city}, note = ${b.note} where phone = ${phone} and status = 'new' and created_at > app_now() - interval '1 day' returning id`;
    if (!again.length) await tx`insert into leads (name, gym, phone, city, note, created_at) values (${b.name}, ${b.gym}, ${phone}, ${b.city}, ${b.note}, app_now())`;
  });
});
