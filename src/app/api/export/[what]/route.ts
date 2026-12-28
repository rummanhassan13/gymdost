import { isIsoDate, addDays, addMonths } from "@/lib/dates";
import { audit } from "@/server/audit";
import { AppError, forbidden } from "@/server/errors";
import { gymRoute } from "@/server/http";
import { exportCsv, readExportName } from "@/server/services/exports";
import { readMonth } from "@/server/services/reports";

/**
 * GET /api/export/members | payments | checkins | audit, with ?month=2026-12 or ?from=&to= for the dated ones.
 * Reading keeps working after a gym's plan has ended, so its records are never locked in.
 */
export const GET = gymRoute(["owner", "manager"], async (c) => {
  if (c.role === "support") throw forbidden("Support visits can't download a gym's records.");
  const what = readExportName(c.params.what);
  const month = readMonth(c.query.get("month"));
  const from = month ? `${month}-01` : c.query.get("from"), to = month ? addDays(addMonths(`${month}-01`, 1), -1) : c.query.get("to");
  for (const d of [from, to]) if (d && !isIsoDate(d)) throw new AppError("bad_date", "Use dates like 2026-12-31.");
  const { parts, count } = await exportCsv(c, what, { from, to });
  await audit(c, "Downloaded records", `${{ members: "Members", payments: "Payments", checkins: "Check-ins", audit: "Audit trail" }[what]} · ${count.toLocaleString("en-PK")} rows`);
  const enc = new TextEncoder();
  let i = 0;
  // Streamed, because hosts limit the size of an answer sent in one piece.
  const body = new ReadableStream({ pull(s) { if (i < parts.length) s.enqueue(enc.encode(parts[i++])); else s.close(); } });
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff",
      "content-disposition": `attachment; filename="${what}-${month ?? c.today}.csv"`,
    },
  });
});
