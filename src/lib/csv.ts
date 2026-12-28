/**
 * One cell of a CSV file, safe to open in Excel or Google Sheets.
 * - Text that a spreadsheet would run as a formula (a member called "=HYPERLINK(...)") gets a ' in front.
 * - Transaction IDs of 16 digits or more also get one, because Excel rounds long numbers and loses the end.
 */
export function csvCell(v: unknown): string {
  if (v === undefined || v === null) return "";
  let s = String(v);
  if (typeof v !== "number" && (/^[\s\u00a0\u200b-\u200f\ufeff]*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(s) || /^[\t\r\n]/.test(s) || /^\d{16,}$/.test(s))) s = `'${s}`;
  return /[",;\r\n\t]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvLine = (cells: unknown[]) => cells.map(csvCell).join(",") + "\r\n";

export function toCsv(rows: Record<string, string | number | null | undefined>[]) {
  if (!rows.length) return "";
  const cols = Object.keys(rows[0]);
  return csvLine(cols) + rows.map((r) => csvLine(cols.map((c) => r[c]))).join("");
}

export function download(filename: string, content: string, type = "text/csv;charset=utf-8") {
  // BOM so Excel opens Urdu text correctly
  const blob = new Blob(["\ufeff" + content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
