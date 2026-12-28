"use client";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Undo2, Upload, Wrench } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { TEMPLATE, undoWarning, useCheck, useImport, useLastImport, type ImportFile } from "@/components/import";
import { ImportPhone } from "@/components/phone/screens/Import";
import { usePhone } from "@/components/phone/use-phone";
import { Button, cx, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import { download } from "@/lib/csv";
import { displayPhone, fmtDateTime, fmtLongDate, digitsOnly, num, pkr } from "@/lib/format";
import { FIELDS, MAX_ROWS, UNDO_WORDS, type FieldKey, type PlanChoice, type SheetRow } from "@/lib/import";

export default function ImportPage() {
  return usePhone() ? <ImportPhone /> : <ImportWide />;
}
function ImportWide() {
  const { allowed, canWrite, file, saved, error, onFile, onSample, setSaved, restart } = useImport();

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
              <Button onClick={restart}>Back to import</Button>
            </div>
          </Panel>
        ) : file ? <Check key={file.name + file.sheet.rows.length} file={file} onCancel={restart} onSaved={setSaved} />
        : (
          <div className="space-y-4">
            {canWrite ? <DropZone onFile={onFile} onSample={onSample} error={error} /> : <Panel><Empty title="Nothing can be added right now" body="The import is available again once your Nafaro plan is active." /></Panel>}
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
  const { last, can, ask, setAsk, busy, undo } = useLastImport();
  if (!last) return null;
  return (
    <Panel>
      <PanelHead title="Last import" sub={`${num(last.members)} members from ${last.fileName || "a spreadsheet"} · ${last.createdName}, ${fmtDateTime(last.createdAt)}`}
        action={can && <Button size="sm" onClick={() => setAsk(true)}><Undo2 size={14} /> Undo</Button>} />
      <p className="px-5 py-3 text-sm text-ink-3">{last.undo === "ok" || last.undo === "archived" ? "You can undo this within 24 hours, as long as none of these members has paid or visited." : UNDO_WORDS[last.undo]}</p>
      <Modal open={ask} onClose={() => setAsk(false)} title="Undo this import" width={440}>
        <p className="text-sm text-ink-2">{undoWarning(last)}</p>
        <div className="mt-5 flex justify-end gap-2"><Button onClick={() => setAsk(false)}>Keep them</Button><Button variant="danger" disabled={busy} onClick={undo}>{busy ? "Undoing…" : `Remove ${num(last.members)} members`}</Button></div>
      </Modal>
    </Panel>
  );
}

function Check({ file, onCancel, onSaved }: { file: ImportFile; onCancel: () => void; onSaved: (n: number) => void }) {
  const {
    gym, plans, map, setColumn, setChoice, setOrder, optIn, setOptIn, preview, checking, saving, error, ready, ask, unused, noDate, planError, blocked, bad, save,
    show, showOnly, list, at, pages, setPage, editing, setEditing, toggleOut, leaveOutBad, checkAgain, typed, keys, fix, why, button, title, sub,
  } = useCheck(file, onSaved);
  return (
    <div className="space-y-4">
      <Panel>
        <PanelHead title="Match your columns" sub={`${file.name} · ${num(file.sheet.rows.length)} rows`} action={<Button size="sm" variant="ghost" onClick={onCancel}>Use a different file</Button>} />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((f) => (
            <Field key={f.key} label={f.key === "name" ? `${f.label} (needed)` : f.label} hint={f.hint}>
              <select className={inputCls} value={map[f.key] ?? ""} onChange={(e) => setColumn(f.key, e.target.value)}>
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
              const set = (n: PlanChoice) => setChoice(p.key, n);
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
          <PanelHead title={title} sub={sub}
            action={bad.length > 0 && !planError && <Button size="sm" onClick={leaveOutBad}>Leave out {bad.length === 1 ? "that row" : `these ${num(bad.length)}`}</Button>} />
          {preview && (
            <>
              <div className="border-b border-line px-4 py-3"><Tabs value={show} onChange={showOnly} items={[{ value: "bad", label: `Problems (${num(bad.length)})` }, { value: "all", label: `All rows (${num(preview.rows.length)})` }]} /></div>
              {list.length === 0 ? <Empty title="No problems left" /> : (
                <div className={cx("overflow-x-auto transition-opacity", checking && "opacity-60")}>
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="text-left text-xs text-ink-3"><tr className="border-b border-line">{["Row", "Name", "Phone", "Plan and fee", "Next due", "Check", ""].map((h, i) => <th key={i} className="px-3 py-2.5 font-medium first:pl-5 last:pr-5">{h}</th>)}</tr></thead>
                    <tbody className="divide-y divide-line">
                      {list.map((r) => editing === r.row
                        ? <EditRow key={r.row} row={typed(r.row)} keys={keys} onSave={(v) => fix(r.row, v)} onCancel={() => setEditing(null)} />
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
                              <button className="text-ink-3 underline" onClick={() => toggleOut(r.row)} aria-label={`${r.leftOut ? "Bring back" : "Leave out"} row ${r.row}`}>{r.leftOut ? "Bring back" : "Leave out"}</button>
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
            {error && <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue" role="alert">{error}{!saving && !preview && <button className="ml-2 underline" onClick={checkAgain}>Check again</button>}</p>}
            <div className="flex flex-wrap items-center justify-end gap-3">
              {why && <span className="text-sm text-ink-3">{why}</span>}
              <Button variant="dark" disabled={blocked} onClick={save}>{button}</Button>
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
