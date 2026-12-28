import { can } from "@/lib/types";
import { gymRoute } from "@/server/http";
import { dashboard } from "@/server/services/reports";

export const GET = gymRoute(["owner", "manager", "receptionist"], (c) => dashboard(c, can(c.role, "totals") || c.role === "support", c.role));
