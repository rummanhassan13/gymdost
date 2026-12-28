import { readBody } from "@/server/body";
import { publicRoute } from "@/server/http";
import { receiveWebhook } from "@/server/services/billing";

/** Payment companies call this. The signature is checked over the exact bytes they sent. */
export const POST = publicRoute(async (r) => {
  const raw = (await readBody(r.req)).toString("utf8");
  return receiveWebhook(r.params.provider, raw, r.req.headers);
});
