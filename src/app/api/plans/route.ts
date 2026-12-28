import { gymRoute } from "@/server/http";
import { createPlan, listPlans } from "@/server/services/plans";
import { planFields } from "./fields";

export const GET = gymRoute(["owner", "manager", "receptionist"], async (c) => listPlans(c.tx));
export const POST = gymRoute(["owner", "manager"], async (c) => createPlan(c, await c.body(planFields)));
