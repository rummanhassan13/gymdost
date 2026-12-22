"use client";

import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, Wrench } from "lucide-react";
import Link from "next/link";
import Papa from "papaparse";
import { useMemo, useRef, useState } from "react";
import { Button, PageHead, Panel, PanelHead, Pill, cx, inputCls } from "@/components/ui";
import { download } from "@/lib/csv";
import { addDays, addMonths, displayPhone, fmtDate, isoDate, normalisePhone, pkr } from "@/demo/format";
import { useStore } from "@/demo/store";
import type { Lang, Plan } from "@/demo/types";

type FieldKey = "name" | "phone" | "plan" | "fee" | "due" | "joined";
const FIELDS: { key: FieldKey; label: string; required?: boolean; guesses: RegExp }[] = [
  { key: "name", label: "Member name", required: true, guesses: /name|naam|member/i },
  { key: "phone", label: "WhatsApp / phone", required: true, guesses: /phone|mobile|number|whats|contact|cell/i },
  { key: "plan", label: "Plan", guesses: /plan|package|type/i },
  { key: "fee", label: "Monthly fee", guesses: /fee|amount|price|rs|pkr/i },
  { key: "due", label: "Next due date", guesses: /due|renew|expir|next/i },
  { key: "joined", label: "Joining date", guesses: /join|start|admission|since/i },
];

const SAMPLE = `Name,Mobile No,Package,Fees,Joining Date,Expiry
Shahid Afridi Khan,0301-5550142,Gym,5000,14/03/2025,14/DUE
Mehreen Saeed,03215550177,Ladies,4500,02/07/2025,DUE_SOON
Zubair Lodhi,+92 333 5550199,Gym + Cardio,6500,21/01/2026,OVERDUE
Kiran Waheed,0345 5550110,Student,3500,05/09/2025,DUE_LATER
Tariq Jamil,  0300555012,Gym,5000,11/11/2025,DUE_LATER
Nabeel Ashraf,0302-5550134,Gym,5000,20/10/2025,
Ali Hamza,0301-5550142,Gym,5000,14/03/2025,DUE_LATER
Rida Fatima,0331-5550185,Ladies,4500,18/05/2025,DUE_TODAY`;

function sampleCsv() {
  // Fill relative due dates so the sample always looks current
  const t = new Date();
  const f = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  return SAMPLE.replace("14/DUE", f(addDays(t, 9)))
    .replace("DUE_SOON", f(addDays(t, 2)))
    .replace("DUE_SOON", f(addDays(t, 5)))
    .replace("OVERDUE", f(addDays(t, -2)))
    .replace("DUE_LATER", f(addDays(t, 17)))
    .replace("DUE_LATER", f(addDays(t, 24)))
    .replace("DUE_LATER", f(addDays(t, 12)))
    .replace("DUE_TODAY", f(t));
}

function parseAnyDate(s: string): string | null {
  const v = (s ?? "").trim();
  if (!v) return null;
  let m = v.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/); // DD/MM/YYYY, the format used in Pakistan
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const d = new Date(y, Number(m[2]) - 1, Number(m[1]));
    return isNaN(d.getTime()) ? null : isoDate(d);
  }
  m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return v;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : isoDate(d);
}

function guessPlan(planText: string, fee: number, plans: Plan[]) {
  const t = (planText ?? "").toLowerCase();
  if (/ladies|women|female/.test(t)) return plans.find((p) => p.id === "ladies")!;
  if (/student/.test(t)) return plans.find((p) => p.id === "student")!;
  if (/cardio/.test(t)) return plans.find((p) => p.id === "cardio")!;
  if (/quarter|3 ?month/.test(t)) return plans.find((p) => p.id === "quarter")!;
  const byFee = plans.find((p) => p.price === fee);
  return byFee ?? plans[0];
}

export default function ImportPage() {
  const members = useStore((s) => s.members);
  const plans = useStore((s) => s.plans);
  const defaultLang = useStore((s) => s.settings.defaultLang);
  const importMembers = useStore((s) => s.importMembers);
  const toast = useStore((s) => s.toast);
  const [fileName, setFileName] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [data, setData] = useState<Record<string, string>[]>([]);
  const [map, setMap] = useState<Record<FieldKey, string>>({} as Record<FieldKey, string>);
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  const load = (text: string, name: string) => {
    setError("");
    setDone(null);
    const res = Papa.parse<Record<string, string>>(text.trim(), { header: true, skipEmptyLines: true });
    const hs = (res.meta.fields ?? []).filter(Boolean);
    if (!hs.length || !res.data.length) {
      setError("That file has no rows we can read. Save the sheet as CSV with the column names in the first row.");
      return;
    }
    setFileName(name);
    setHeaders(hs);
    setData(res.data);
    const used = new Set<string>();
    const guess = {} as Record<FieldKey, string>;
    for (const f of FIELDS) {
      const h = hs.find((x) => !used.has(x) && f.guesses.test(x));
      if (h) {
        guess[f.key] = h;
        used.add(h);
      }
    }
    setMap(guess);
  };

  const onFile = (f?: File) => {
    if (!f) return;
    if (!/\.csv$/i.test(f.name)) {
      setError("Please upload a .csv file. In Excel: File → Save As → CSV. In Google Sheets: File → Download → CSV.");
      return;
    }
    f.text().then((t) => load(t, f.name));
  };

  const existingPhones = useMemo(() => new Set(members.map((m) => m.phone)), [members]);
  const rows = useMemo(() => {
    const seen = new Set<string>();
    const today = isoDate(new Date());
    return data.map((r) => {
      const name = (r[map.name] ?? "").trim();
      const rawPhone = r[map.phone] ?? "";
      const phone = normalisePhone(rawPhone);
      const fee = Number(String(r[map.fee] ?? "").replace(/[^\d]/g, "")) || 0;
      const plan = guessPlan(r[map.plan] ?? "", fee, plans);
      const joined = parseAnyDate(r[map.joined] ?? "");
      let due = parseAnyDate(r[map.due] ?? "");
      const notes: { tone: "fix" | "bad"; text: string }[] = [];
      if (phone && rawPhone.trim() !== phone.replace(/^\+92/, "0")) notes.push({ tone: "fix", text: "Phone tidied" });
      if (!due) {
        due = joined ? addMonths(joined, plan.months) : addMonths(today, plan.months);
        notes.push({ tone: "fix", text: "No due date: worked out from joining date" });
      }
      let error = "";
      if (!name) error = "Name missing";
      else if (!phone) error = "Phone number isn't a Pakistani mobile";
      else if (existingPhones.has(phone)) error = "Already a member with this number";
      else if (seen.has(phone)) error = "Same number twice in this file";
      if (phone) seen.add(phone);
      if (fee && fee !== plan.price) notes.push({ tone: "fix", text: `Fee ${pkr(fee)} matched to closest plan` });
      return { name, rawPhone, phone, plan, joined: joined ?? addMonths(due, -plan.months), due, error, notes };
    });
  }, [data, map, plans, existingPhones]);

  const ok = rows.filter((r) => !r.error);
  const ready = headers.length > 0 && map.name && map.phone;

  return (
    <>
      <PageHead
        title="Import members"
        sub="Bring your register or Google Sheet across in one go. We tidy phone numbers, spot duplicates and work out missing due dates before anything is saved."
        action={
          <Button onClick={() => download("gymdost-member-template.csv", "Name,Mobile No,Package,Fees,Joining Date,Expiry\n")}>
            <Download size={16} /> Blank template
          </Button>
        }
      />

      {done !== null ? (
        <Panel className="anim-rise p-8 text-center">
          <CheckCircle2 size={36} className="mx-auto text-paid" />
          <h2 className="mt-3 text-2xl font-semibold">{done} members imported</h2>
          <p className="mx-auto mt-1 max-w-[52ch] text-ink-2">They&apos;re on the members list with their renewal dates, and the reminder schedule already includes them. Next step: enrol their fingerprints using each member&apos;s device ID.</p>
          <div className="mt-5 flex justify-center gap-2">
            <Link href="/app/members">
              <Button variant="dark">See members</Button>
            </Link>
            <Button
              onClick={() => {
                setDone(null);
                setHeaders([]);
                setData([]);
              }}
            >
              Import another file
            </Button>
          </div>
        </Panel>
      ) : headers.length === 0 ? (
        <Panel className="p-6">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              onFile(e.dataTransfer.files?.[0]);
            }}
            className={cx("rounded-[16px] border-2 border-dashed px-6 py-14 text-center transition-colors", drag ? "border-iron bg-chalk" : "border-line-strong")}
          >
            <FileSpreadsheet size={36} className="mx-auto text-ink-3" />
            <p className="mt-3 text-lg font-medium">Drop your member list here</p>
            <p className="mx-auto mt-1 max-w-[52ch] text-sm text-ink-3">A CSV file with one member per row. Column names can be anything: you&apos;ll match them on the next step.</p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <Button variant="dark" onClick={() => inputRef.current?.click()}>
                <Upload size={16} /> Choose file
              </Button>
              <Button onClick={() => load(sampleCsv(), "sample-register.csv")}>Try a messy sample sheet</Button>
            </div>
            <input ref={inputRef} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
            {error && <p className="mt-4 text-sm text-overdue">{error}</p>}
          </div>
        </Panel>
      ) : (
        <div className="space-y-4">
          <Panel>
            <PanelHead title="Match your columns" sub={`${fileName} · ${data.length} rows`} action={<Button size="sm" variant="ghost" onClick={() => setHeaders([])}>Use a different file</Button>} />
            <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
              {FIELDS.map((f) => (
                <label key={f.key} className="block text-sm">
                  <span className="mb-1.5 block font-medium">
                    {f.label} {f.required && <span className="text-overdue">*</span>}
                  </span>
                  <select className={inputCls} value={map[f.key] ?? ""} onChange={(e) => setMap((m) => ({ ...m, [f.key]: e.target.value }))}>
                    <option value="">Not in this file</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </Panel>

          {ready && (
            <Panel className="overflow-hidden">
              <PanelHead
                title={`${ok.length} ready to import`}
                sub={rows.length - ok.length ? `${rows.length - ok.length} rows will be skipped. Fix them in your sheet and import again, or add them by hand.` : "Everything checks out."}
                action={
                  <Button
                    variant="dark"
                    disabled={!ok.length}
                    onClick={() => {
                      const n = importMembers(
                        ok.map((r) => ({
                          name: r.name,
                          phone: r.phone!,
                          gender: "M",
                          planId: r.plan.id,
                          joinDate: r.joined,
                          renewalDate: r.due,
                          optIn: true,
                          lang: defaultLang as Lang,
                        })),
                      );
                      setDone(n);
                      toast({ title: `${n} members imported`, tone: "ok" });
                    }}
                  >
                    Import {ok.length} members
                  </Button>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="text-left text-xs text-ink-3">
                    <tr className="border-b border-line">
                      <th className="px-5 py-2.5 font-medium">Name</th>
                      <th className="px-2 py-2.5 font-medium">Phone</th>
                      <th className="px-2 py-2.5 font-medium">Plan</th>
                      <th className="px-2 py-2.5 font-medium">Next due</th>
                      <th className="px-5 py-2.5 font-medium">Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((r, i) => (
                      <tr key={i} className={cx(r.error && "bg-overdue-soft/50")}>
                        <td className="px-5 py-2.5 font-medium">{r.name || <span className="text-ink-3">—</span>}</td>
                        <td className="px-2 py-2.5">
                          {r.phone ? displayPhone(r.phone) : <span className="text-overdue">{r.rawPhone || "—"}</span>}
                        </td>
                        <td className="px-2 py-2.5">{r.plan.name}</td>
                        <td className="px-2 py-2.5">{fmtDate(r.due, { day: "numeric", month: "short", year: "numeric" })}</td>
                        <td className="px-5 py-2.5">
                          <div className="flex flex-wrap gap-1">
                            {r.error ? (
                              <Pill tone="bad">
                                <AlertTriangle size={11} /> {r.error}
                              </Pill>
                            ) : r.notes.length === 0 ? (
                              <Pill tone="ok">OK</Pill>
                            ) : (
                              r.notes.map((n) => (
                                <Pill key={n.text} tone="warn">
                                  <Wrench size={11} /> {n.text}
                                </Pill>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          )}
        </div>
      )}
    </>
  );
}
