import { gymRoute } from "@/server/http";
import { reach } from "@/server/services/messages";

/** Who can get messages and who hasn't agreed to them. */
export const GET = gymRoute(["owner", "manager", "receptionist"], reach);
