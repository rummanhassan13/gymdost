import { z } from "zod";
import { gymRoute, text } from "@/server/http";
import { MAX_ROWS } from "@/lib/import";
import { lastImport, previewImport, saveImport } from "@/server/services/importer";

export const maxDuration = 60;

const cell = z.string().max(2000).optional();
const Body = z.object({
  fileName: text(200),
  // The exact limit is checked again with a clear message; this only stops something absurd.
  rows: z.array(z.object({ row: z.int().min(1), name: cell, phone: cell, plan: cell, fee: cell, due: cell, joined: cell, owes: cell, gender: cell, code: cell, notes: cell })).max(MAX_ROWS * 4),
  dateOrder: z.enum(["dmy", "mdy"]).optional(),
  plans: z.record(z.string(), z.union([
    z.object({ planId: z.uuid() }),
    z.object({ name: text(80), price: z.int().min(0).max(10_000_000).nullable(), months: z.int().min(1).max(36) }),
  ])).optional(),
  leaveOut: z.array(z.int()).optional(),
  optIn: z.boolean().default(false),
  /** true: check only. Must be said out loud, so a half-written request can't save anything. */
  dryRun: z.boolean(),
});

export const GET = gymRoute(["owner", "manager"], (c) => lastImport(c));
export const POST = gymRoute(["owner", "manager"], async (c) => {
  const { dryRun, ...b } = await c.body(Body);
  return dryRun ? previewImport(c, b) : saveImport(c, b);
}, { maxBody: 6_000_000, tooBig: "That file is too big. Split it into smaller files." });
