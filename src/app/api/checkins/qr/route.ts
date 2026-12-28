import { gymRoute } from "@/server/http";
import { entranceCode, newEntranceCode } from "@/server/services/checkins";

/** The code to print for the entrance. POST makes a new one, which ends the old one. */
export const GET = gymRoute(["owner", "manager", "receptionist"], entranceCode);
export const POST = gymRoute(["owner"], newEntranceCode);
