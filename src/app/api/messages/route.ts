import { z } from "zod";
import { AppError } from "@/server/errors";
import { gymRoute } from "@/server/http";
import { history, toSend } from "@/server/services/messages";

const Filter = z.object({
  view: z.enum(["todo", "history"]).default("todo"),
  status: z.enum(["opened", "skipped", "failed"]).optional(),
  template: z.enum(["before", "today", "overdue", "confirmed", "partial", "summary"]).optional(),
  q: z.string().max(80).transform((s) => s.replace(/[\u0000-\u001f]/g, "").trim()).optional(),
  before: z.uuid().optional(),
});

/** ?view=todo: the list to send, worded from today's data. ?view=history: everything that left the list, newest first. */
export const GET = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const f = Filter.safeParse(Object.fromEntries([...c.query].filter(([, v]) => v)));
  if (!f.success) throw new AppError("invalid", "This filter isn't valid.", 422);
  return f.data.view === "todo" ? toSend(c) : history(c, f.data);
});
