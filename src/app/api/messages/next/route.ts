import { gymRoute } from "@/server/http";
import { nextToSend } from "@/server/services/messages";

/** Takes the next message for this person, so nobody else sends it at the same time. */
export const POST = gymRoute(["owner", "manager", "receptionist"], nextToSend);
