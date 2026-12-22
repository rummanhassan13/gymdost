import { gymRoute } from "@/server/http";
import { billingView } from "@/server/services/billing";

/** Plan, trial, this month's estimate, invoices and how to pay. The owner's only (and GymDost support can look). */
export const GET = gymRoute(["owner"], (c) => billingView(c.tx, c.gymId));
