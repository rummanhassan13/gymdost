import { gymRoute } from "@/server/http";
import { counts } from "@/server/services/messages";

export const GET = gymRoute(["owner", "manager", "receptionist"], counts);
