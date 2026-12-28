"use client";

import Papa from "papaparse";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError, refresh, useApi } from "@/lib/api";
import { csvLine } from "@/lib/csv";
import { addDays } from "@/lib/dates";
import { num } from "@/lib/format";
import { decodeSheet, FIELDS, guessColumns, MAX_ROWS, pickRows, readTable, type DateOrder, type FieldKey, type ImportPreview, type LastImport, type PlanChoice, type Sheet, type SheetRow } from "@/lib/import";
import { toast } from "@/lib/toast";
import type { Plan } from "@/lib/types";
import { useCan, useCanWrite, useGym, useToday } from "./session";

/* What the import knows and does, for the page on a computer and the screens on a phone. */

/** An empty sheet to fill in. */
export const TEMPLATE = csvLine(["Name", "Mobile", "Plan", "Fee", "Joining date", "Next due date", "Owes from before", "Gender", "Notes"]);
/** Made-up people with the mistakes real registers have. Dates are worked out so the sample always looks current. */
function sampleSheet(today: string) {
  const d = (n: number) => addDays(today, n).split("-").reverse().join("/");
  return [
    ["Name", "Mobile No", "Package", "Fees", "Joining Date", "Expiry", "Balance"],
    ["Sample Member One", "0300-0000101", "Monthly", "5000", "14/03/2025", d(9), ""], ["Sample Member Two", "03000000102", "Ladies", "4,500", "02 Jul 2025", d(2), ""],
    ["Sample Member Three", "+92 300 0000103", "Gym + Cardio", "Rs. 6,500/-", "21-01-26", d(-2), "1500"], ["نمونہ ممبر", "3000000104", "gym+cardio", "6500", "05/09/2025", d(17), ""],
    ["Sample Member Five", "0300000010", "Monthly", "5000", "11/11/2025", d(24), ""], ["", "", "", "", "", "", ""],
    ["Sample Member Six", "0300-0000106", "Monthly", "5000", "20/10/2025", "", ""], ["Sample Member One", "0300 0000101", "Monthly", "5000", "14/03/2025", d(9), ""], ["Sample Sister", "0300-0000102", "Ladies", "4500", "18/05/2025", d(0), ""],
  ].map((r) => csvLine(r)).join("");
}
const PAGE = 50;
export type ImportFile = { name: string; sheet: Sheet };

/** Choosing a file and reading it. Nothing leaves the browser here. */
export function useImport() {
  const allowed = useCan("totals"), canWrite = useCanWrite(), today = useToday();
  const [file, setFile] = useState<ImportFile | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [error, setError] = useState("");

  const load = (bytes: Uint8Array | string, name: string) => {
    setError(""); setSaved(null);
    const text = typeof bytes === "string" ? bytes : decodeSheet(bytes);
    const sheet = readTable(Papa.parse<string[]>(text, { skipEmptyLines: false }).data);
    if (!sheet?.rows.length) return setError("That file has no members we can read. Save the sheet as CSV, with one member on each row.");
    if (sheet.rows.length > MAX_ROWS) return setError(`A file can have up to ${num(MAX_ROWS)} members. This one has ${num(sheet.rows.length)}. Split it into smaller files.`);
    setFile({ name, sheet });
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    if (/\.(xlsx?|ods|numbers)$/i.test(f.name)) return setError("Save it as CSV first. In Excel: File, Save As, CSV UTF-8. In Google Sheets: File, Download, Comma-separated values.");
    if (f.size > 5_000_000) return setError("That file is too big for a member list. Check it's the right one.");
    load(new Uint8Array(await f.arrayBuffer()), f.name);
  };
  return { allowed, canWrite, file, saved, error, onFile, setSaved, onSample: () => load(sampleSheet(today), "sample-sheet.csv"), restart: () => { setSaved(null); setFile(null); } };
}

/** The last import, and taking it back. */
export function useLastImport() {
  const { data: last } = useApi<LastImport | null>("/api/import");
  const canWrite = useCanWrite();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const can = last?.undo === "ok" || last?.undo === "archived";
  const undo = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ members: number; kept: boolean }>(`/api/import/${last!.id}/undo`);
      toast({ tone: "ok", title: "Import undone", body: r.kept ? `${num(r.members)} members are now marked as left, so the door machine removes them too.` : `${num(r.members)} members were taken out again.` });
    } catch (e) { toast({ tone: "warn", title: e instanceof ApiError ? e.message : "Something went wrong. Try again." }); }
    setBusy(false); setAsk(false);
    void refresh();
  };
  return { last: last && !last.undoneAt ? last : null, can: can && canWrite, ask, setAsk, busy, undo };
}
/** What happens to the members of an import that is undone. */
export const undoWarning = (last: LastImport) => last.undo === "ok" ? `All ${num(last.members)} members from this file are removed, with any changes made to them since. Plans it created go too if nobody else is on them.` : `All ${num(last.members)} members from this file are marked as left. They stay on record because they were already sent to the door machine.`;

/** Everything between choosing a file and saving it. The server checks each change and nothing is saved until the button. */
export function useCheck(file: ImportFile, onSaved: (n: number) => void) {
  const gym = useGym();
  const { data: plans } = useApi<Plan[]>("/api/plans");
  const [map, setMap] = useState(() => guessColumns(file.sheet));
  const [edits, setEdits] = useState<Record<number, Partial<SheetRow>>>({});
  const [leaveOut, setLeaveOut] = useState<number[]>([]);
  const [order, setOrder] = useState<DateOrder | undefined>();
  const [choices, setChoices] = useState<Record<string, PlanChoice>>({});
  const [optIn, setOptIn] = useState<boolean | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"all" | "bad" | null>(null);
  const [page, setPage] = useState(0);
  const [editing, setEditing] = useState<number | null>(null);
  const [again, setAgain] = useState(0);
  const turn = useRef(0);

  const rows = useMemo(() => pickRows(file.sheet, map).map((r) => (edits[r.row] ? { ...r, ...edits[r.row] } : r)), [file, map, edits]);
  const body = useMemo(() => ({ fileName: file.name, rows, dateOrder: order, plans: choices, leaveOut }), [file.name, rows, order, choices, leaveOut]);
  const ready = map.name !== undefined;
  useEffect(() => {
    if (!ready) return;
    const mine = ++turn.current;
    setChecking(true);
    const t = setTimeout(async () => {
      try {
        const p = await api.post<ImportPreview>("/api/import", { ...body, optIn: false, dryRun: true });
        if (mine === turn.current) { setPreview(p); setError(""); setChecking(false); }
      } catch (e) {
        if (mine === turn.current) { setError(e instanceof ApiError ? e.message : "The file couldn't be checked. Try again."); setChecking(false); }
      }
    }, 300);
    return () => clearTimeout(t);
  }, [body, ready, again]);

  const save = async () => {
    setSaving(true); setError("");
    try {
      const p = await api.post<ImportPreview>("/api/import", { ...body, optIn: !!optIn, dryRun: false });
      void refresh();
      onSaved(p.saved!.members);
    } catch (e) {
      if (e instanceof ApiError && e.data?.rows) setPreview(e.data);
      setError(e instanceof ApiError ? (e.status === 0 ? "No connection, so we don't know if it was saved. Check the members list before you try again. The same people can't be added twice." : e.message) : "Something went wrong. Nothing was saved.");
      setSaving(false);
    }
  };

  const bad = preview?.rows.filter((r) => r.errors.length && !r.leftOut) ?? [];
  const show = tab ?? (bad.length ? "bad" : "all");
  const list = show === "bad" ? bad : preview?.rows ?? [];
  const pages = Math.max(1, Math.ceil(list.length / PAGE)), at = Math.min(page, pages - 1);
  const ask = preview?.dates.ask;
  const unused = file.sheet.headers.filter((_, i) => !Object.values(map).includes(i) && file.sheet.rows.some((r) => r.cells[i]));
  const noDate = map.due === undefined;
  const planError = preview?.plans.some((p) => p.error);
  const blocked = !preview || checking || saving || bad.length > 0 || !!ask || preview.ready === 0 || optIn === null;
  const setColumn = (key: FieldKey, v: string) => { setMap((m) => { const n = { ...m }; if (v === "") delete n[key]; else n[key] = Number(v); return n; }); setEdits({}); setPage(0); };
  const toggleOut = (row: number) => setLeaveOut((l) => (l.includes(row) ? l.filter((x) => x !== row) : [...l, row]));
  const leaveOutBad = () => { setLeaveOut((l) => [...new Set([...l, ...bad.map((r) => r.row)])]); setTab(null); };
  return {
    gym, plans, map, setColumn, setChoice: (key: string, c: PlanChoice) => setChoices((x) => ({ ...x, [key]: c })), order, setOrder, optIn, setOptIn, preview, checking, saving, error, ready, ask, unused, noDate, planError, blocked, bad, save,
    show, showOnly: (t: "all" | "bad") => { setTab(t); setPage(0); }, list: list.slice(at * PAGE, at * PAGE + PAGE), at, pages, setPage,
    editing, setEditing, toggleOut, leaveOutBad, checkAgain: () => setAgain(again + 1),
    /** The row as it was typed, and the fields worth showing when it has to be fixed */
    typed: (row: number) => rows.find((x) => x.row === row)!, keys: FIELDS.map((f) => f.key).filter((k) => k === "phone" || k === "name" || map[k] !== undefined),
    fix: (row: number, v: Partial<SheetRow>) => { setEdits((e) => ({ ...e, [row]: v })); setEditing(null); },
    /** Why the button is off, in words */
    why: preview && !checking && !saving && blocked ? (bad.length ? "Fix or leave out the problem rows first." : ask ? "Say how dates are written first." : preview.ready === 0 ? "There's nobody to import." : "Answer the WhatsApp question first.") : "",
    button: saving ? "Importing…" : checking ? "Checking…" : `Import ${num(preview?.ready ?? 0)} ${preview?.ready === 1 ? "member" : "members"}`,
    title: preview ? `${num(preview.ready)} ready to import` : error ? "The rows couldn't be checked" : "Checking the rows…",
    sub: !preview ? undefined : bad.length ? `${num(bad.length)} ${bad.length === 1 ? "row has" : "rows have"} a problem. Fix them here or leave them out. Nothing is saved while a row has a problem.` : `Everything checks out.${preview.leftOut ? ` ${num(preview.leftOut)} left out.` : ""}`,
  };
}
