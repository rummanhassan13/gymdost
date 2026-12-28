import { z } from "zod";
import { finishMfa } from "@/server/auth";
import { publicRoute } from "@/server/http";

export const POST = publicRoute(async (r) => finishMfa((await r.body(z.object({ code: z.string().min(6).max(40) }))).code));
