import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { can } from "@/lib/types";
import { AppError } from "@/server/errors";
import { gymRoute, text } from "@/server/http";
import { recordPayment } from "@/server/services/payments";
import { ledger, readMonth } from "@/server/services/reports";

const Query = z.object({
  day: z.string().refine(isIsoDate, "isn't a real date").nullable(),
  method: z.enum(["cash", "digital", "raast", "wallet", "bank", "card"]).nullable(),
  staff: z.uuid().nullable(),
  status: z.enum(["confirmed", "reversed"]).nullable(),
  q: z.string().max(80).nullable(),
  page: z.coerce.number().int().min(1).max(100_000),
});

/** The ledger. Everyone at the desk can look up a payment; totals are only for the owner and manager. */
export const GET = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const v = (k: string) => c.query.get(k) || null;
  const q = Query.safeParse({ day: v("day"), method: v("method"), staff: v("staff"), status: v("status"), q: v("q"), page: v("page") ?? 1 });
  if (!q.success) throw new AppError("invalid", `${q.error.issues[0].path[0]?.toString()}: ${q.error.issues[0].message}`, 422);
  return ledger(c, { ...q.data, month: readMonth(v("month"), true) }, can(c.role, "totals") || c.role === "support");
});

const New = z.object({
  memberId: z.uuid(),
  amount: z.int(),
  method: z.enum(["cash", "raast", "wallet", "bank", "card"]),
  ref: text(60).nullish(),
  acceptShort: z.boolean().optional(),
  acceptReason: text(300).optional(),
  idempotencyKey: z.string().regex(/^[\w-]{8,80}$/, "isn't valid").optional(),
});
export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(New);
  if (b.acceptShort && can(c.role, "override") && (b.acceptReason ?? "").length < 3) throw new AppError("reason", "Give a reason for accepting less than the fee.");
  return recordPayment(c, { ...b, source: "desk" });
});
