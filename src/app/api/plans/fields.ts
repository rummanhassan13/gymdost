import { z } from "zod";
import { text } from "@/server/http";

export const planFields = z.object({
  name: text(80, 1),
  price: z.number().int("use whole rupees").min(0).max(10_000_000),
  months: z.number().int().min(1, "choose 1 to 36 months").max(36, "choose 1 to 36 months"),
});
