import { z } from "zod";
import { gymRoute } from "@/server/http";
import { updatePlan } from "@/server/services/plans";
import { planFields } from "../fields";

/** Change name, price or months, or { active: false } to retire and { active: true } to bring back. */
export const PATCH = gymRoute(["owner", "manager"], async (c) => {
  await updatePlan(c, c.params.id, await c.body(planFields.extend({ active: z.boolean() }).partial().strict()));
});
