import { gymRoute } from "@/server/http";
import { restartPlan } from "@/server/services/billing";

/** Takes back a cancellation, or starts again after the plan ended. */
export const POST = gymRoute(["owner"], (c) => restartPlan(c.gymId, c), { whenLocked: true });
