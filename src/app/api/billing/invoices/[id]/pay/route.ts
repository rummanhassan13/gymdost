import { gymRoute } from "@/server/http";
import { startOnlinePayment } from "@/server/services/billing";

/** Starts an online payment, when a payment company is set up. */
export const POST = gymRoute(["owner"], (c) => startOnlinePayment(c.gymId, c.params.id), { whenLocked: true });
