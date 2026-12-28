import type { Invoice } from "@/lib/billing-types";
import { notFound } from "@/server/errors";
import { gymRoute } from "@/server/http";

/** One invoice with the gym's name, for the printable page. */
export const GET = gymRoute(["owner"], async (c) => {
  const [i] = await c.tx`
    select i.id, i.number, i.plan, i.period_start, i.period_end, i.active_members, i.amount, i.status, i.issued_at, i.due_date, i.method, i.ref, i.paid_at, i.note, i.test_money,
      g.name as gym, g.area, g.city from invoices i join gyms g on g.id = i.gym_id where i.id = ${c.params.id}`;
  if (!i) throw notFound("Invoice");
  return i as unknown as Invoice & { gym: string; area: string; city: string };
});
