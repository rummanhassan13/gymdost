import { z } from "zod";
import { testMoneyAllowed, testWebhook } from "@/server/billing/provider";
import { notFound } from "@/server/errors";
import { gymRoute } from "@/server/http";
import { receiveWebhook } from "@/server/services/billing";

/** Pretends the owner paid, by sending the same signed message a real company would. Doesn't exist on a real site. */
export const POST = gymRoute(["owner"], async (c) => {
  if (!testMoneyAllowed()) throw notFound("Page");
  const { invoiceId } = await c.body(z.object({ invoiceId: z.uuid() }));
  const [i] = await c.tx`select amount from invoices where id = ${invoiceId}`;
  if (!i) throw notFound("Invoice");
  const w = testWebhook({ invoiceId, amount: i.amount });
  return receiveWebhook("test", w.body, w.headers);
}, { whenLocked: true });
