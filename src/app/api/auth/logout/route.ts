import { endSession } from "@/server/auth";
import { publicRoute } from "@/server/http";

export const POST = publicRoute(async () => { await endSession(); });
