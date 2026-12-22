import { AppError } from "@/server/errors";
import { publicRoute } from "@/server/http";
import { receiveWebhook } from "@/server/services/billing";

/** Payment companies call this. The signature is checked over the exact bytes they sent. */
export const POST = publicRoute(async (r) => {
  const raw = await r.req.text();
  if (raw.length > 100_000) throw new AppError("too_big", "Too large", 413);
  return receiveWebhook(r.params.provider, raw, r.req.headers);
});
