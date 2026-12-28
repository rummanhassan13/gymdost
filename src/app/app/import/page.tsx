"use client";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Undo2, Upload, Wrench } from "lucide-react";
import Link from "next/link";
import Papa from "papaparse";
import { useEffect, useMemo, useRef, useState } from "react";
import { useCan, useCanWrite, useGym, useToday } from "@/components/session";
import { Button, cx, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import { api, ApiError, refresh, useApi } from "@/lib/api";
import { csvLine, download } from "@/lib/csv";
import { addDays } from "@/lib/dates";
import { displayPhone, fmtDateTime, fmtLongDate, digitsOnly, num, pkr } from "@/lib/format";
import { decodeSheet, FIELDS, guessColumns, MAX_ROWS, pickRows, readTable, UNDO_WORDS, type DateOrder, type FieldKey, type ImportPreview, type LastImport, type PlanChoice, type Sheet, type SheetRow } from "@/lib/import";
import { toast } from "@/lib/toast";
import type { Plan } from "@/lib/types";

const TEMPLATE = csvLine(["Name", "Mobile", "Plan", "Fee", "Joining date", "Next due date", "Owes from before", "Gender", "Notes"]);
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

export default function ImportPage() {
  const allowed = useCan("totals"), canWrite = useCanWrite(), today = useToday();
  const [file, setFile] = useState<{ name: string; sheet: Sheet } | null>(null);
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

  return (
    <>
      <PageHead title="Import members" sub="Bring your register or Google Sheet across in one go. We tidy phone numbers, spot duplicates and show you every row before anything is saved."
        action={<Button onClick={() => download("nafaro-members.csv", TEMPLATE)}><Download size={16} /> Blank sheet</Button>} />
      {!allowed ? <Panel><Empty title="Only the owner or manager can import members" /></Panel>
        : saved !== null ? (
          <Panel className="p-8 text-center">
            <CheckCircle2 size={36} className="mx-auto text-paid" />
            <h2 className="mt-3 text-2xl font-bold">{num(saved)} {saved === 1 ? "member" : "members"} imported</h2>
            <p className="mx-auto mt-1 max-w-[52ch] text-ink-2">They&apos;re on the members list with their due dates. Next, enrol their fingerprints on the door machine using each member&apos;s number.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Link href="/app/members" className="inline-flex h-10 items-center rounded-[10px] bg-iron px-4 text-sm font-medium text-white hover:bg-iron-2">See members</Link>
              <Button onClick={() => { setSaved(null); setFile(null); }}>Back to import</Button>
            </div>
          </Panel>
        ) : file ? <Check key={file.name + file.sheet.rows.length} file={file} onCancel={() => setFile(null)} onSaved={setSaved} />
        : (
          <div className="space-y-4">
            {canWrite ? <DropZone onFile={onFile} onSample={() => load(sampleSheet(today), "sample-sheet.csv")} error={error} /> : <Panel><Empty title="Nothing can be added right now" body="The import is available again once your Nafaro plan is active." /></Panel>}
            <LastImportPanel />
          </div>
        )}
    </>
  );
}

function DropZone({ onFile, onSample, error }: { onFile: (f?: File) => void; onSample: () => void; error: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <Panel className="p-4 md:p-6">
      <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); onFile(e.dataTransfer.files?.[0]); }}
        className={cx("rounded-[16px] border-2 border-dashed px-6 py-14 text-center transition-colors", drag ? "border-iron bg-chalk" : "border-line-strong")}>
        <FileSpreadsheet size={36} className="mx-auto text-ink-3" />
        <p className="mt-3 text-lg font-medium">Drop your member list here</p>
        <p className="mx-auto mt-1 max-w-[52ch] text-sm text-ink-3">A CSV file with one member on each row, up to {num(MAX_ROWS)}. Columns can have any name: you match them in the next step.</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button variant="dark" onClick={() => input.current?.click()}><Upload size={16} /> Choose file</Button>
          <Button onClick={onSample}>Try a messy sample</Button>
        </div>
        <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv,.xlsx,.xls" className="hidden" aria-label="Member list file" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
        {error && <p className="mt-4 text-sm text-overdue" role="alert">{error}</p>}
      </div>
    </Panel>
  );
}

function LastImportPanel() {
  const { data: last } = useApi<LastImport | null>("/api/import");
  const canWrite = useCanWrite();
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!last || last.undoneAt) return null;
  const can = last.undo === "ok" || last.undo === "archived";
  const undo = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ members: number; kept: boolean }>(`/api/import/${last.id}/undo`);
      toast({ tone: "ok", title: "Import undone", body: r.kept ? `${num(r.members)} members are now marked as left, so the door machine removes them too.` : `${num(r.members)} members were taken out again.` });
    } catch (e) { toast({ tone: "warn", title: e instanceof ApiError ? e.message : "Something went wrong. Try again." }); }
    setBusy(false); setAsk(false);
    void refresh();
  };
  return (
    <Panel>
      <PanelHead title="Last import" sub={`${num(last.members)} members from ${last.fileName || "a spreadsheet"} · ${last.createdName}, ${fmtDateTime(last.createdAt)}`}
        action={can && canWrite && <Button size="sm" onClick={() => setAsk(true)}><Undo2 size={14} /> Undo</Button>} />
      <p className="px-5 py-3 text-sm text-ink-3">{last.undo === "ok" || last.undo === "archived" ? "You can undo this within 24 hours, as long as none of these members has paid or visited." : UNDO_WORDS[last.undo]}</p>
      <Modal open={ask} onClose={() => setAsk(false)} title="Undo this import" width={440}>
        <p className="text-sm text-ink-2">{last.undo === "ok" ? `All ${num(last.members)} members from this file are removed, with any changes made to them since. Plans it created go too if nobody else is on them.` : `All ${num(last.members)} members from this file are marked as left. They stay on record because they were already sent to the door machine.`}</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setAsk(false)}>Keep them</Button><Button variant="danger" disabled={busy} onClick={undo}>{busy ? "Undoing…" : `Remove ${num(last.members)} members`}</Button></div>
      </Modal>
    </Panel>
  );
}

/** Everything between choosing a file and saving it. The server checks each change and nothing is saved until the button. */
function Check({ file, onCancel, onSaved }: { file: { name: string; sheet: Sheet }; onCancel: () => void; onSaved: (n: number) => void }) {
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

  return (
    <div className="space-y-4">
      <Panel>
        <PanelHead title="Match your columns" sub={`${file.name} · ${num(file.sheet.rows.length)} rows`} action={<Button size="sm" variant="ghost" onClick={onCancel}>Use a different file</Button>} />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.key === "name" ? `${f.label} (needed)` : f.label} hint={f.hint}>
              <select className={inputCls} value={map[f.key] ?? ""} onChange={(e) => { const v = e.target.value; setMap((m) => { const n = { ...m }; if (v === "") delete n[f.key]; else n[f.key] = Number(v); return n; }); setEdits({}); setPage(0); }}>
                <option value="">Not in this file</option>
                {file.sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
              </select>
            </Field>
          ))}
        </div>
        {ready && unused.length > 0 && <p className="px-5 pb-5 text-sm text-ink-2">Not used: {unused.join(", ")}. If one of them says who has left, leave those rows out below.</p>}
        {!ready && <p className="px-5 pb-5 text-sm text-overdue" role="alert">Choose the column with the members&apos; names.</p>}
      </Panel>

      {ready && noDate && (
        <Panel className="border-marigold bg-marigold-soft p-5">
          <p className="font-medium">There&apos;s no due date for these members</p>
          <p className="mt-1 text-sm text-ink-2">{map.joined === undefined ? "Everyone will be added as due today, also people who have already paid." : "We'll use the day of the month they joined, so people who are late won't show as late."} If a column says when the fee is due or runs out, choose it under Next due date.</p>
        </Panel>
      )}

      {ready && ask && (
        <Panel className="border-marigold bg-marigold-soft p-5">
          <p className="font-medium">How are dates written in this file?</p>
          <p className="mt-1 text-sm text-ink-2">It has dates like {ask.example}, which can be read two ways.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => setOrder("dmy")}>Day first: {ask.dmy}</Button>
            <Button onClick={() => setOrder("mdy")}>Month first: {ask.mdy}</Button>
          </div>
        </Panel>
      )}

      {ready && preview && (
        <Panel>
          <PanelHead title="Match your plans" sub="Choose which of your plans each one is, or let us create it." />
          <ul className="divide-y divide-line">
            {preview.plans.map((p) => {
              const c = p.choice, isNew = !("planId" in c), name = p.text || "No plan written";
              const set = (n: PlanChoice) => setChoices((x) => ({ ...x, [p.key]: n }));
              return (
                <li key={p.key} className="grid items-end gap-3 px-5 py-4 text-sm md:grid-cols-[1fr_240px_2fr]">
                  <span className="self-center"><span className="font-medium">{name}</span> <span className="text-ink-3">· {num(p.members)} {p.members === 1 ? "member" : "members"}</span></span>
                  <select className={inputCls} aria-label={`Plan for ${name}`} value={"planId" in c ? c.planId : "new"} onChange={(e) => set(e.target.value === "new" ? { name: (p.text || "New plan").slice(0, 80), price: null, months: 1 } : { planId: e.target.value })}>
                    <option value="new">Create a new plan</option>
                    {plans?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name} · {pkr(x.price)}</option>)}
                  </select>
                  {isNew && (
                    <span className="grid grid-cols-[1fr_110px_90px] gap-2">
                      <input className={inputCls} aria-label={`Name of the new plan for ${name}`} value={c.name} maxLength={80} onChange={(e) => set({ ...c, name: e.target.value })} />
                      <input className={inputCls} aria-label={`Price for ${name}`} inputMode="numeric" placeholder="Price" value={c.price ?? ""} onChange={(e) => { const v = digitsOnly(e.target.value).slice(0, 8); set({ ...c, price: v ? Math.min(10_000_000, Number(v)) : null }); }} />
                      <select className={inputCls} aria-label={`Length of ${name}`} value={c.months} onChange={(e) => set({ ...c, months: Number(e.target.value) })}>{[...new Set([1, 2, 3, 6, 12, c.months])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m} mo</option>)}</select>
                    </span>
                  )}
                  {p.error && <p className="text-overdue md:col-span-3">{p.error}</p>}
                </li>
              );
            })}
          </ul>
          {preview.dates.used && !ask && (
            <p className="border-t border-line px-5 py-3 text-sm text-ink-2">Dates are read {preview.dates.order === "dmy" ? "day first, so 3/4 is 3 April" : "month first, so 3/4 is 4 March"}. <button className="underline" onClick={() => setOrder(preview.dates.order === "dmy" ? "mdy" : "dmy")}>Change</button></p>
          )}
        </Panel>
      )}

      {ready && (
        <Panel className="overflow-hidden">
          <PanelHead title={preview ? `${num(preview.ready)} ready to import` : error ? "The rows couldn't be checked" : "Checking the rows…"}
            sub={!preview ? undefined : bad.length ? `${num(bad.length)} ${bad.length === 1 ? "row has" : "rows have"} a problem. Fix them here or leave them out. Nothing is saved while a row has a problem.` : `Everything checks out.${preview.leftOut ? ` ${num(preview.leftOut)} left out.` : ""}`}
            action={bad.length > 0 && !planError && <Button size="sm" onClick={() => { setLeaveOut((l) => [...new Set([...l, ...bad.map((r) => r.row)])]); setTab(null); }}>Leave out {bad.length === 1 ? "that row" : `these ${num(bad.length)}`}</Button>} />
          {preview && (
            <>
              <div className="border-b border-line px-4 py-3"><Tabs value={show} onChange={(v) => { setTab(v); setPage(0); }} items={[{ value: "bad", label: `Problems (${num(bad.length)})` }, { value: "all", label: `All rows (${num(preview.rows.length)})` }]} /></div>
              {list.length === 0 ? <Empty title="No problems left" /> : (
                <div className={cx("overflow-x-auto transition-opacity", checking && "opacity-60")}>
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="text-left text-xs text-ink-3"><tr className="border-b border-line">{["Row", "Name", "Phone", "Plan and fee", "Next due", "Check", ""].map((h, i) => <th key={i} className="px-3 py-2.5 font-medium first:pl-5 last:pr-5">{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line">
                      {list.slice(at * PAGE, at * PAGE + PAGE).map((r) => editing === r.row
                        ? <EditRow key={r.row} row={rows.find((x) => x.row === r.row)!} keys={FIELDS.map((f) => f.key).filter((k) => k === "phone" || k === "name" || map[k] !== undefined)} onSave={(v) => { setEdits((e) => ({ ...e, [r.row]: v })); setEditing(null); }} onCancel={() => setEditing(null)} />
                        : (
                          <tr key={r.row} className={cx("align-top", r.leftOut ? "text-ink-3" : r.errors.length > 0 && "bg-overdue-soft/50")}>
                            <td className="py-2.5 pl-5 pr-3 text-ink-3">{r.row}</td>
                            <td className={cx("px-3 py-2.5 font-medium", r.leftOut && "line-through")} dir="auto">{r.name || "—"}</td>
                            <td className="whitespace-nowrap px-3 py-2.5">{r.phone ? displayPhone(r.phone) : <span className={r.rawPhone ? "text-overdue" : "text-ink-3"}>{r.rawPhone || "None"}</span>}</td>
                            <td className="px-3 py-2.5">{r.planName}{r.fee !== null && <span className="block text-xs text-ink-3">{pkr(r.fee)}</span>}</td>
                            <td className="whitespace-nowrap px-3 py-2.5">{fmtLongDate(r.due)}</td>
                            <td className="px-3 py-2.5">
                              <span className="flex flex-wrap gap-1">
                                {r.leftOut ? <Pill>Left out</Pill> : r.errors.length ? r.errors.map((e) => <Pill key={e} tone="bad"><AlertTriangle size={11} className="shrink-0" /> {e}</Pill>)
                                  : r.notes.length ? r.notes.map((n) => <Pill key={n} tone="warn"><Wrench size={11} className="shrink-0" /> {n}</Pill>) : <Pill tone="ok">OK</Pill>}
                              </span>
                            </td>
                            <td className="whitespace-nowrap py-2.5 pl-3 pr-5 text-right text-xs">
                              {!r.leftOut && <button className="mr-3 underline" onClick={() => setEditing(r.row)} aria-label={`Fix row ${r.row}`}>Fix</button>}
                              <button className="text-ink-3 underline" onClick={() => setLeaveOut((l) => (r.leftOut ? l.filter((x) => x !== r.row) : [...l, r.row]))} aria-label={`${r.leftOut ? "Bring back" : "Leave out"} row ${r.row}`}>{r.leftOut ? "Bring back" : "Leave out"}</button>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
              {pages > 1 && <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm"><Button size="sm" disabled={at === 0} onClick={() => setPage(at - 1)}>Back</Button><span className="text-ink-3">Page {at + 1} of {num(pages)}</span><Button size="sm" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>Next</Button></div>}
            </>
          )}
          <div className="space-y-4 border-t border-line p-5">
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-1 font-medium">Have these members agreed to get WhatsApp messages from {gym.name}?</legend>
              <label className="flex gap-2"><input type="radio" name="optin" checked={optIn === true} onChange={() => setOptIn(true)} /> Yes, they gave us their number for fee reminders and receipts</label>
              <label className="flex gap-2"><input type="radio" name="optin" checked={optIn === false} onChange={() => setOptIn(false)} /> Not yet. We&apos;ll turn it on for each member once they agree</label>
            </fieldset>
            {error && <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue" role="alert">{error}{!saving && !preview && <button className="ml-2 underline" onClick={() => setAgain(again + 1)}>Check again</button>}</p>}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {preview && !checking && !saving && blocked && <span className="text-sm text-ink-3">{bad.length ? "Fix or leave out the problem rows first." : ask ? "Say how dates are written first." : preview.ready === 0 ? "There's nobody to import." : "Answer the WhatsApp question first."}</span>}
              <Button variant="dark" disabled={blocked} onClick={save}>{saving ? "Importing…" : checking ? "Checking…" : `Import ${num(preview?.ready ?? 0)} ${preview?.ready === 1 ? "member" : "members"}`}</Button>
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}

function EditRow({ row, keys, onSave, onCancel }: { row: SheetRow; keys: FieldKey[]; onSave: (v: Partial<SheetRow>) => void; onCancel: () => void }) {
  const [v, setV] = useState<Partial<Record<FieldKey, string>>>(() => Object.fromEntries(keys.map((k) => [k, row[k] ?? ""])));
  return (
    <tr className="bg-chalk"><td colSpan={7} className="px-5 py-4">
      <form onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
        <p className="mb-3 text-sm font-medium">Row {row.row}. Clear the phone to bring this member in without one.</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {keys.map((k) => <Field key={k} label={FIELDS.find((f) => f.key === k)!.label}><input className={inputCls} dir="auto" value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
        </div>
        <div className="mt-3 flex justify-end gap-2"><Button type="button" size="sm" onClick={onCancel}>Cancel</Button><Button type="submit" size="sm" variant="dark">Use this</Button></div>
      </form>
    </td></tr>
  );
}
