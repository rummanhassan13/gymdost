import { z } from "zod";
import { normalisePhone } from "@/lib/format";
import { AppError } from "@/server/errors";
import { audit } from "@/server/audit";
import { gymRoute, text } from "@/server/http";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use a time like 10:00");
const Settings = z.object({
  name: text(80, 2), area: text(80), city: text(60), ownerPhone: text(30), raastId: text(60), accountTitle: text(80),
  defaultLang: z.enum(["en", "roman", "ur"]), graceDays: z.int().min(0).max(30),
  remindDaysBefore: z.int().min(0).max(15), remindOnDay: z.boolean(), remindDaysAfter: z.int().min(0).max(30), remindTime: time,
  autoReminders: z.boolean(), dailySummary: z.boolean(), dailySummaryTime: time,
}).partial().strict();

export const PATCH = gymRoute(["owner"], async (c) => {
  const b = await c.body(Settings);
  if (!Object.keys(b).length) return;
  if (b.ownerPhone) {
    const p = normalisePhone(b.ownerPhone);
    if (!p) throw new AppError("bad_phone", "Enter a Pakistani mobile number, like 0300 1234567.");
    b.ownerPhone = p;
  }
  const [before] = await c.tx`select * from gyms where id = ${c.gymId}`;
  await c.tx`update gyms set ${c.tx(b as Record<string, any>)} where id = ${c.gymId}`;
  const changed = Object.entries(b).filter(([k, v]) => before[k] !== v).map(([k, v]) => `${k}: ${before[k] || "empty"} → ${v}`);
  if (changed.length) await audit(c, "Changed gym settings", changed.join(", "), "gym", c.gymId);
});
