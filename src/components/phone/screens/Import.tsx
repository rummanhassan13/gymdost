"use client";
import { CircleCheck, Download, FileSpreadsheet, FlaskConical, Monitor, PenLine, TriangleAlert, Undo2, Upload, Wrench } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { TEMPLATE, undoWarning, useCheck, useImport, useLastImport, type ImportFile } from "@/components/import";
import { Button, cx, Field, inputCls, Modal } from "@/components/ui";
import { download } from "@/lib/csv";
import { digitsOnly, displayPhone, fmtDateTime, fmtLongDate, num, pkr } from "@/lib/format";
import { FIELDS, MAX_ROWS, UNDO_WORDS, type FieldKey, type ImportRow, type PlanChoice, type SheetRow } from "@/lib/import";
import { FootSheet, Note, PickRow } from "../form";
import { AppHeader, Chips, Group, IconTile, Nothing, Row, Waiting } from "../kit";

export function ImportPhone() {
  const { allowed, canWrite, file, saved, error, onFile, onSample, setSaved, restart } = useImport();
  const input = useRef<HTMLInputElement>(null);
  if (!allowed) return <><AppHeader title="Import members" /><Nothing title="Only the owner or manager can import members" /></>;
  if (saved !== null) return (
    <>
      <AppHeader title={`${num(saved)} ${saved === 1 ? "member" : "members"} imported`} sub="They're on the members list with their due dates." />
      <div className="rounded-[18px] bg-paper p-5 text-center">
        <CircleCheck size={44} aria-hidden className="mx-auto text-paid" />
        <p className="mx-auto mt-3 max-w-[36ch] text-[16px] leading-snug text-ink-2">Next, enrol their fingerprints on the door machine using each member&apos;s number.</p>
      </div>
      <div className="mt-4 space-y-2">
        <Link href="/app/members" className="flex h-14 items-center justify-center rounded-[12px] bg-iron text-[17px] font-medium text-white active:bg-iron-2">See members</Link>
        <Button className="w-full" onClick={restart}>Back to import</Button>
      </div>
    </>
  );
  if (file) return (
    <>
      <AppHeader title="Import members" sub={<span className="[overflow-wrap:anywhere]">{file.name} · {num(file.sheet.rows.length)} rows</span>}>
        <button type="button" onClick={restart} className="-mb-2 mt-1 flex min-h-11 items-center text-[15px] font-medium text-marigold">Use a different file</button>
      </AppHeader>
      <Check key={file.name + file.sheet.rows.length} file={file} onSaved={(n) => { setSaved(n); window.scrollTo?.(0, 0); }} />
    </>
  );
  return (
    <>
      <AppHeader title="Import members" sub="Bring your register or Google Sheet across in one go. You see every member before anything is saved." />
      {canWrite ? (
        <>
          <div className="mb-5 rounded-[18px] bg-paper p-5">
            <span className="flex size-14 items-center justify-center rounded-[16px] bg-chalk"><FileSpreadsheet size={28} aria-hidden /></span>
            <p className="mt-4 text-[17px] font-semibold leading-snug">Choose your member list</p>
            <p className="mt-1 text-[15px] leading-snug text-ink-2">A CSV file with one member on each row, up to {num(MAX_ROWS)}. Columns can have any name: you match them in the next step.</p>
            {error && <p role="alert" className="mt-3 rounded-[14px] bg-overdue-soft px-4 py-3 text-[15px] leading-snug text-overdue">{error}</p>}
            <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => input.current?.click()}><Upload size={20} aria-hidden /> Choose file</Button>
            {/* Android's file list goes by kind and not by name, and phones don't agree on what kind a CSV is */}
            <input ref={input} type="file" accept=".csv,.tsv,.txt,text/csv,text/comma-separated-values,text/tab-separated-values,text/plain,application/csv,application/vnd.ms-excel,.xlsx,.xls" className="hidden" aria-label="Member list file" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div className="mb-5 flex gap-3 rounded-[18px] bg-paper px-4 py-4">
            <Monitor size={22} aria-hidden className="mt-0.5 shrink-0 text-ink-3" />
            <p className="text-[15px] leading-snug text-ink-2"><span className="font-semibold text-ink">A long list is easier on a computer.</span> Sign in to Nafaro there and open Import members. A short list works well here too.</p>
          </div>
        </>
      ) : <div className="mb-5"><Nothing title="Nothing can be added right now" body="The import is available again once your Nafaro plan is active." /></div>}
      <Last />
      <Group title="Need a start?">
        <Row lead={<IconTile><Download size={20} /></IconTile>} title="Blank sheet" sub="Fill it in, then choose it here" chevron={false} onClick={() => download("nafaro-members.csv", TEMPLATE)} />
        {canWrite && <Row lead={<IconTile><FlaskConical size={20} /></IconTile>} title="Try a messy sample" sub="Made-up members. Nothing is saved until you say so" onClick={onSample} />}
      </Group>
    </>
  );
}

function Last() {
  const { last, can, ask, setAsk, busy, undo } = useLastImport();
  if (!last) return null;
  return (
    <Group title="Last import">
      <div className="p-4">
        <p className="text-[16px] font-medium leading-snug [overflow-wrap:anywhere]">{num(last.members)} members from {last.fileName || "a spreadsheet"}</p>
        <p className="mt-0.5 text-[14px] text-ink-3">{last.createdName}, {fmtDateTime(last.createdAt)}</p>
        <p className="mt-2 text-[15px] leading-snug text-ink-2">{last.undo === "ok" || last.undo === "archived" ? "You can undo this within 24 hours, as long as none of these members has paid or visited." : UNDO_WORDS[last.undo]}</p>
        {can && <Button className="mt-3 w-full" onClick={() => setAsk(true)}><Undo2 size={18} aria-hidden /> Undo</Button>}
      </div>
      <Modal open={ask} onClose={() => setAsk(false)} title="Undo this import">
        <p className="text-[15px] leading-snug text-ink-2">{undoWarning(last)}</p>
        <div className="mt-5 space-y-2"><Button variant="danger" className="w-full" disabled={busy} onClick={undo}>{busy ? "Undoing…" : `Remove ${num(last.members)} members`}</Button><Button className="w-full" onClick={() => setAsk(false)}>Keep them</Button></div>
      </Modal>
    </Group>
  );
}

const tap = "flex min-h-[52px] w-full items-center justify-center text-[15px] font-medium text-ink-2 active:bg-chalk";

/** The same checks as on a computer, with every row as a card instead of a line in a wide table. */
function Check({ file, onSaved }: { file: ImportFile; onSaved: (n: number) => void }) {
  const c = useCheck(file, onSaved);
  const { gym, plans, map, preview, checking, saving, error, ready, ask, unused, noDate, bad } = c;
  const [every, setEvery] = useState(false);
  // Matched columns first; the ones this file doesn't have stay out of the way
  const used = FIELDS.filter((f) => f.key === "name" || map[f.key] !== undefined || (f.key === "due" && noDate)), shown = every ? FIELDS : used;
  const fixing = c.editing === null ? null : c.typed(c.editing), fixed = c.editing === null ? undefined : preview?.rows.find((r) => r.row === c.editing);
  return (
    <>
      <Group title="Your columns">
        {shown.map((f) => (
          <PickRow key={f.key} label={f.key === "name" ? `${f.label} (needed)` : f.label} title={f.label} sub={f.hint} value={map[f.key] ?? ""} onChange={(v) => c.setColumn(f.key, v)}
            shown={map[f.key] !== undefined ? <bdi className="font-medium text-ink">{file.sheet.headers[map[f.key]!]}</bdi> : f.key === "name" ? <span className="font-medium text-overdue">Choose</span> : "Not in this file"}>
            <option value="">Not in this file</option>
            {file.sheet.headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
          </PickRow>
        ))}
        {!every && used.length < FIELDS.length && <button type="button" className={tap} onClick={() => setEvery(true)}>Show {FIELDS.length - used.length} more</button>}
      </Group>
      {!ready && <Note tone="bad">Choose the column with the members&apos; names.</Note>}
      {ready && unused.length > 0 && <p className="-mt-2 mb-5 px-1 text-[14px] leading-snug text-ink-3 [overflow-wrap:anywhere]">Not used: {unused.join(", ")}. If one of them says who has left, leave those rows out below.</p>}

      {ready && noDate && <Note><span className="font-semibold">There&apos;s no due date for these members.</span> {map.joined === undefined ? "Everyone will be added as due today, also people who have already paid." : "We'll use the day of the month they joined, so people who are late won't show as late."} If a column says when the fee is due or runs out, choose it under Next due date.</Note>}
      {ready && ask && (
        <section className="mb-5 rounded-[18px] bg-marigold-soft p-4">
          <p className="text-[17px] font-semibold leading-snug">How are dates written in this file?</p>
          <p className="mt-1 text-[15px] leading-snug text-ink-2">It has dates like {ask.example}, which can be read two ways.</p>
          <div className="mt-3 space-y-2"><Button className="w-full" onClick={() => c.setOrder("dmy")}>Day first: {ask.dmy}</Button><Button className="w-full" onClick={() => c.setOrder("mdy")}>Month first: {ask.mdy}</Button></div>
        </section>
      )}

      {ready && preview && preview.plans.length > 0 && (
        <Group title="Your plans">
          {preview.plans.map((p) => {
            const choice = p.choice, isNew = !("planId" in choice), name = p.text || "No plan written";
            const set = (n: PlanChoice) => c.setChoice(p.key, n), chosen = "planId" in choice ? plans?.find((x) => x.id === choice.planId) : undefined;
            return (
              <div key={p.key}>
                <PickRow label={`Plan for ${name}`} title={<bdi>{name}</bdi>} sub={`${num(p.members)} ${p.members === 1 ? "member" : "members"}`} value={"planId" in choice ? choice.planId : "new"} shown={isNew ? "Create a new plan" : chosen ? `${chosen.name} · ${pkr(chosen.price)}` : "One of your plans"}
                  onChange={(v) => set(v === "new" ? { name: (p.text || "New plan").slice(0, 80), price: null, months: 1 } : { planId: v })}>
                  <option value="new">Create a new plan</option>
                  {plans?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name} · {pkr(x.price)}</option>)}
                </PickRow>
                {isNew && (
                  <div className="space-y-2 px-4 pb-4">
                    <input className={inputCls} dir="auto" autoComplete="off" aria-label={`Name of the new plan for ${name}`} value={choice.name} maxLength={80} onChange={(e) => set({ ...choice, name: e.target.value })} />
                    <div className="grid grid-cols-2 gap-2">
                      <input className={inputCls} aria-label={`Price for ${name}`} inputMode="numeric" enterKeyHint="done" placeholder="Price in PKR" value={choice.price ?? ""} onChange={(e) => { const v = digitsOnly(e.target.value).slice(0, 8); set({ ...choice, price: v ? Math.min(10_000_000, Number(v)) : null }); }} />
                      <select className={inputCls} aria-label={`Length of ${name}`} value={choice.months} onChange={(e) => set({ ...choice, months: Number(e.target.value) })}>{[...new Set([1, 2, 3, 6, 12, choice.months])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 1 ? "1 month" : `${m} months`}</option>)}</select>
                    </div>
                  </div>
                )}
                {p.error && <p className="px-4 pb-3 text-[15px] leading-snug text-overdue">{p.error}</p>}
              </div>
            );
          })}
          {preview.dates.used && !ask && (
            <Row title={preview.dates.order === "dmy" ? "Dates are read day first" : "Dates are read month first"} sub={preview.dates.order === "dmy" ? "So 3/4 is 3 April" : "So 3/4 is 4 March"} trail={<span className="font-medium underline">Change</span>} chevron={false} onClick={() => c.setOrder(preview.dates.order === "dmy" ? "mdy" : "dmy")} />
          )}
        </Group>
      )}

      {ready && (
        <>
          <h2 className="px-1 text-[21px] font-extrabold tracking-[-0.02em]" aria-live="polite">{c.title}</h2>
          {c.sub && <p className="mb-3 mt-1 px-1 text-[15px] leading-snug text-ink-2">{c.sub}</p>}
          {!preview ? !error && <div className="mt-3"><Waiting rows={5} /></div> : (
            <>
              <Chips label="Which rows" value={c.show} onChange={c.showOnly} items={[{ value: "bad", label: "Problems", count: bad.length }, { value: "all", label: "All rows", count: preview.rows.length }]} />
              {bad.length > 0 && !c.planError && <Button className="mb-4 w-full" onClick={c.leaveOutBad}>Leave out {bad.length === 1 ? "that row" : `these ${num(bad.length)}`}</Button>}
              {c.list.length === 0 ? <div className="mb-5"><Nothing title="No problems left" /></div> : (
                <Group className={cx("transition-opacity", checking && "opacity-60")}>
                  {c.list.map((r) => <Card key={r.row} r={r} onFix={() => c.setEditing(r.row)} onOut={() => c.toggleOut(r.row)} />)}
                  {c.pages > 1 && <div className="flex items-center justify-between px-3 py-2.5 text-[14px]"><Button className="!h-11" disabled={c.at === 0} onClick={() => c.setPage(c.at - 1)}>Back</Button><span className="text-ink-3">Page {c.at + 1} of {num(c.pages)}</span><Button className="!h-11" disabled={c.at >= c.pages - 1} onClick={() => c.setPage(c.at + 1)}>Next</Button></div>}
                </Group>
              )}
            </>
          )}
          <fieldset className="mb-4 mt-4 overflow-hidden rounded-[18px] bg-paper">
            <legend className="sr-only">Have these members agreed to get WhatsApp messages from {gym.name}?</legend>
            <p aria-hidden className="px-4 pb-1 pt-4 text-[17px] font-semibold leading-snug">Have these members agreed to get WhatsApp messages from {gym.name}?</p>
            {([[true, "Yes, they gave us their number for fee reminders and receipts"], [false, "Not yet. We'll turn it on for each member once they agree"]] as const).map(([v, text]) => (
              <label key={text} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 active:bg-chalk"><input type="radio" name="optin" className="size-[22px] shrink-0 accent-[#18252b]" checked={c.optIn === v} onChange={() => c.setOptIn(v)} /><span className="text-[15px] leading-snug">{text}</span></label>
            ))}
          </fieldset>
          {error && <Note tone="bad" action={!saving && !preview && <button type="button" onClick={c.checkAgain}>Check again</button>}>{error}</Note>}
          {c.why && <p className="mb-2 px-1 text-center text-[15px] text-ink-2">{c.why}</p>}
          <Button variant="primary" size="lg" className="w-full" disabled={c.blocked} onClick={c.save}>{c.button}</Button>
        </>
      )}
      {fixing && <Fix key={fixing.row} row={fixing} errors={fixed?.errors ?? []} keys={c.keys} onSave={(v) => c.fix(fixing.row, v)} onClose={() => c.setEditing(null)} />}
    </>
  );
}

/** One row of the file: who, what they pay, when, and what is wrong with it. */
function Card({ r, onFix, onOut }: { r: ImportRow; onFix: () => void; onOut: () => void }) {
  return (
    <div className={cx("px-4 pb-1.5 pt-3.5", r.leftOut && "text-ink-3")}>
      <div className="flex items-baseline justify-between gap-3">
        <p dir="auto" className={cx("min-w-0 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere]", r.leftOut && "line-through")}>{r.name || "No name"}</p>
        <span className="shrink-0 text-[13px] text-ink-3">Row {r.row}</span>
      </div>
      <p className="mt-0.5 text-[14px] leading-snug text-ink-2">{r.phone ? displayPhone(r.phone) : r.rawPhone ? <span className="text-overdue">{r.rawPhone}</span> : "No phone"} · due {fmtLongDate(r.due)}</p>
      <p className="text-[14px] leading-snug text-ink-2"><bdi>{r.planName}</bdi>{r.fee !== null && ` · ${pkr(r.fee)}`}</p>
      {r.leftOut ? <p className="mt-1 text-[14px] font-medium">Left out</p> : (
        <ul className="mt-1 space-y-0.5">
          {r.errors.map((e) => <li key={e} className="flex gap-1.5 text-[14px] font-medium leading-snug text-overdue"><TriangleAlert size={15} aria-hidden className="mt-px shrink-0" />{e}</li>)}
          {!r.errors.length && r.notes.map((n) => <li key={n} className="flex gap-1.5 text-[14px] leading-snug text-due"><Wrench size={15} aria-hidden className="mt-px shrink-0" />{n}</li>)}
        </ul>
      )}
      <div className="-ml-2 mt-0.5 flex gap-2 text-[15px] font-medium">
        {!r.leftOut && <button type="button" className="flex min-h-11 items-center gap-1.5 rounded-[10px] px-2 active:bg-chalk" onClick={onFix} aria-label={`Fix row ${r.row}`}><PenLine size={16} aria-hidden /> Fix</button>}
        <button type="button" className="min-h-11 rounded-[10px] px-2 text-ink-2 active:bg-chalk" onClick={onOut} aria-label={`${r.leftOut ? "Bring back" : "Leave out"} row ${r.row}`}>{r.leftOut ? "Bring back" : "Leave out"}</button>
      </div>
    </div>
  );
}

const KEYBOARD: Partial<Record<FieldKey, "tel" | "numeric">> = { phone: "tel", fee: "numeric", owes: "numeric", code: "numeric" };
function Fix({ row, errors, keys, onSave, onClose }: { row: SheetRow; errors: string[]; keys: FieldKey[]; onSave: (v: Partial<SheetRow>) => void; onClose: () => void }) {
  const [v, setV] = useState<Partial<Record<FieldKey, string>>>(() => Object.fromEntries(keys.map((k) => [k, row[k] ?? ""])));
  return (
    <FootSheet title={`Fix row ${row.row}`} onClose={onClose} foot={<div className="flex gap-2"><Button className="flex-1" onClick={onClose}>Cancel</Button><Button variant="dark" type="submit" form="fixrow" className="flex-[2]">Use this</Button></div>}>
      <form id="fixrow" className="space-y-4 pb-2" onSubmit={(e) => { e.preventDefault(); onSave(v); }}>
        {errors.map((e) => <p key={e} className="flex gap-2 text-[15px] font-medium leading-snug text-overdue"><TriangleAlert size={17} aria-hidden className="mt-px shrink-0" />{e}</p>)}
        <p className="text-[15px] leading-snug text-ink-2">Clear the phone to bring this member in without one.</p>
        {keys.map((k) => <Field key={k} label={FIELDS.find((f) => f.key === k)!.label}><input className={inputCls} dir="auto" autoComplete="off" inputMode={KEYBOARD[k]} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </FootSheet>
  );
}
