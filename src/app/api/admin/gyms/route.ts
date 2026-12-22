import { z } from "zod";
import { userRoute } from "@/server/http";
import { GYM_FILTERS, listGyms } from "@/server/services/admin";

export const GET = userRoute((r) => listGyms((r.query.get("q") ?? "").slice(0, 100), z.enum(GYM_FILTERS).catch("all").parse(r.query.get("status"))), { admin: true });
