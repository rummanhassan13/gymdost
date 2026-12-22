import { gymRoute } from "@/server/http";
import { onePayment } from "@/server/services/reports";

export const GET = gymRoute(["owner", "manager", "receptionist"], (c) => onePayment(c, c.params.id));
