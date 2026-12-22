import { z } from "zod";
import { userRoute } from "@/server/http";
import { listInvoices } from "@/server/services/admin";

export const GET = userRoute((r) => listInvoices(z.enum(["submitted", "open", "all"]).catch("submitted").parse(r.query.get("status"))), { admin: true });
