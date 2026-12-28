import { z } from "zod";
import { ROLES } from "@/lib/types";
import { audit } from "@/server/audit";
import { AppError, notFound } from "@/server/errors";
import { gymRoute, text } from "@/server/http";

export const PATCH = gymRoute(["owner"], async (c) => {
  const b = await c.body(z.object({ name: text(120, 2), role: z.enum(ROLES), active: z.boolean() }).partial().strict());
  const [s] = await c.tx`select * from staff where id = ${c.params.id}`;
  if (!s) throw notFound("Staff member");
  if (b.active && !s.joinedAt) throw new AppError("not_joined", "They need to open their invitation link first.");
  if (Object.keys(b).length) await c.tx`update staff set ${c.tx(b as Record<string, any>)} where id = ${s.id}`.catch((e) => {
    if (e.code === "23514") throw new AppError("last_owner", "A gym needs at least one owner.");
    throw e;
  });
  if (b.active !== undefined && b.active !== s.active) await audit(c, b.active ? "Turned staff access on" : "Turned staff access off", s.name, "staff", s.id);
  if (b.role && b.role !== s.role) await audit(c, "Changed staff role", `${s.name} · ${s.role} → ${b.role}`, "staff", s.id);
});
