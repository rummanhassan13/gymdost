"use client";
import { ChevronLeft, ChevronRight, Download, Lock, Search, Wallet } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { RecordPaymentModal, ReversePaymentModal } from "@/components/payments";
import { useCan, useCanWrite, useMe, useToday } from "@/components/session";
import { Button, cx, Empty, inputCls, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import { useApi } from "@/lib/api";
import { addMonths } from "@/lib/dates";
import { fmtDate, fmtDateTime, num, pkr } from "@/lib/format";
import type { AuditPage, Ledger, LedgerRow } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/types";

/** Waits until typing stops, so every letter isn't a new search. */
function useSettled(v: string, ms = 300) {
  const [s, set] = useState(v);
  useEffect(() => { const t = setTimeout(() => set(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return s;
}
const monthName = (m: string) => fmtDate(`${m}-01`, { month: "long", year: "numeric" });

export default function PaymentsPage() {
  const me = useMe();
  const totals = useCan("totals") || me.role === "support";
  const canPay = useCan("payments") && useCanWrite();
  const [view, setView] = useState<"ledger" | "audit">("ledger");
  const [pay, setPay] = useState(false);
  return (
    <>
      <PageHead title="Payments" sub="Every rupee in one ledger. Payments can't be deleted, only reversed by the owner with a reason, so cash at the desk always adds up."
        action={canPay && <Button variant="dark" onClick={() => setPay(true)}><Wallet size={16} /> Record payment</Button>} />
      {totals && <div className="mb-4"><Tabs value={view} onChange={setView} items={[{ value: "ledger", label: "Ledger" }, { value: "audit", label: "Audit trail" }]} /></div>}
      {view === "ledger" || !totals ? <LedgerView /> : <AuditView />}
      <RecordPaymentModal open={pay} onClose={() => setPay(false)} />
    </>
  );
}

function LedgerView() {
  const today = useToday(), me = useMe();
  const totals = useCan("totals") || me.role === "support", canExport = useCan("totals"), canReverse = useCan("reverse") && useCanWrite();
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [day, setDay] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [method, setMethod] = useState("");
  const [staff, setStaff] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [back, setBack] = useState<LedgerRow | null>(null);
  const query = useSettled(q.trim());
  const params = new URLSearchParams({ month, page: String(page) });
  for (const [k, v] of Object.entries({ day, q: query, method, staff, status })) if (v) params.set(k, v);
  const { data, error, loading, reload } = useApi<Ledger>(`/api/payments?${params}`);
  const pick = (fn: () => void) => { fn(); setPage(1); };
  const move = (n: number) => pick(() => { setMonth(addMonths(`${month}-01`, n).slice(0, 7)); setDay(null); setStaff(""); });
  const filtered = !!(query || method || staff || status || day);
  const period = day ? fmtDate(day, { weekday: "short", day: "numeric", month: "long" }) : month === "all" ? "All months" : monthName(month);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {month !== "all" && (
          <div className="flex items-center rounded-[10px] border border-line-strong bg-paper">
            <button className="p-2.5 text-ink-2 hover:text-ink" onClick={() => move(-1)} aria-label="Earlier month"><ChevronLeft size={16} /></button>
            <span className="min-w-[130px] text-center text-sm font-medium" aria-live="polite">{monthName(month)}</span>
            <button className="p-2.5 text-ink-2 hover:text-ink disabled:opacity-30" onClick={() => move(1)} disabled={month >= thisMonth} aria-label="Later month"><ChevronRight size={16} /></button>
          </div>
        )}
        <Button onClick={() => pick(() => { setMonth(month === "all" ? thisMonth : "all"); setDay(null); setStaff(""); })}>{month === "all" ? "By month" : "All months"}</Button>
        {month === thisMonth && <Button variant={day === today ? "dark" : "outline"} aria-pressed={day === today} onClick={() => pick(() => setDay(day === today ? null : today))}>Today</Button>}
        {canExport && (
          <a className="ml-auto inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-paper px-4 text-sm font-medium hover:bg-chalk" href={`/api/export/payments${month === "all" ? "" : `?month=${month}`}`} download>
            <Download size={16} /> Export to Excel
          </a>
        )}
      </div>

      <div className={cx("grid items-start gap-4", "lg:grid-cols-[1fr_320px]")}>
        <Panel className="min-w-0 overflow-hidden">
          <div className="grid gap-2 border-b border-line p-3 sm:grid-cols-2 xl:grid-cols-[1fr_auto_auto_auto]">
            <label className="relative block">
              <Search size={16} className="absolute left-3 top-3 text-ink-3" aria-hidden />
              <input className={cx(inputCls, "pl-9")} value={q} onChange={(e) => pick(() => setQ(e.target.value))} placeholder="Name, phone, receipt or transaction ID" aria-label="Search payments" />
            </label>
            <select className={inputCls} value={method} onChange={(e) => pick(() => setMethod(e.target.value))} aria-label="Method">
              <option value="">Any method</option>
              <option value="digital">Everything except cash</option>
              {Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select className={inputCls} value={staff} onChange={(e) => pick(() => setStaff(e.target.value))} aria-label="Recorded by">
              <option value="">Anyone</option>
              {data?.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <select className={inputCls} value={status} onChange={(e) => pick(() => setStatus(e.target.value))} aria-label="Status">
              <option value="">All payments</option>
              <option value="confirmed">Confirmed</option>
              <option value="reversed">Reversed</option>
            </select>
          </div>
          {day && <p className="flex items-center justify-between border-b border-line bg-chalk px-4 py-2 text-sm">Only {period} <button className="underline" onClick={() => pick(() => setDay(null))}>Show the whole month</button></p>}
          {error && !data ? <Empty title="The ledger couldn't be loaded" body={error.message} action={<Button onClick={() => reload()}>Try again</Button>} />
            : !data ? <p className="px-5 py-12 text-center text-sm text-ink-3">Loading…</p>
            : data.rows.length === 0 ? <Empty title={filtered ? "No payments match" : "No payments in this month"} body={filtered ? "Try fewer filters, or search all months." : month === thisMonth ? "Payments show here as soon as they're recorded." : undefined} />
            : (
              <table className={cx("w-full text-sm transition-opacity", loading && "opacity-60")}>
                <thead className="text-left text-xs text-ink-3">
                  <tr className="border-b border-line">
                    <th className="px-4 py-2.5 font-medium">Member</th>
                    <th className="px-2 py-2.5 text-right font-medium">Amount</th>
                    <th className="hidden px-3 py-2.5 font-medium md:table-cell">Method</th>
                    <th className="hidden px-2 py-2.5 font-medium md:table-cell">Recorded</th>
                    <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.rows.map((p) => (
                    <tr key={p.id} className="align-top hover:bg-chalk/60">
                      <td className="px-4 py-2.5">
                        <button className="text-left font-medium hover:underline" onClick={() => setDrawer(p.memberId)}>{p.memberName}</button>
                        <p className="text-xs text-ink-3">Receipt {p.receiptNo} · {fmtDateTime(p.paidAt)}</p>
                        <p className="text-xs text-ink-3 md:hidden">{METHOD_LABEL[p.method]}{p.ref && ` · ${p.ref}`} · {p.recordedName}</p>
                        {p.status === "reversed" ? <p className="text-xs text-overdue">Reversed by {p.reversedName} on {fmtDate(p.reversedAt!)}: {p.reverseReason}</p>
                          : p.discount > 0 ? <p className="text-xs text-due">Accepted {pkr(p.discount)} short</p>
                          : p.cycles === 0 && <p className="text-xs text-due">Part payment</p>}
                      </td>
                      <td className={cx("whitespace-nowrap px-2 py-2.5 text-right font-medium", p.status === "reversed" && "text-ink-3 line-through")}>{pkr(p.amount)}</td>
                      <td className="hidden px-3 py-2.5 md:table-cell">{METHOD_LABEL[p.method]}{p.ref && <span className="block break-all text-xs text-ink-3">{p.ref}</span>}</td>
                      <td className="hidden px-2 py-2.5 md:table-cell">{p.recordedName}{p.source !== "desk" && <span className="ml-1.5"><Pill tone="info">{p.source === "inbox" ? "Screenshot" : "Import"}</Pill></span>}
                        {fmtDate(p.recordedAt) !== fmtDate(p.paidAt) && <span className="block text-xs text-ink-3">Entered {fmtDate(p.recordedAt)}</span>}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs">
                        <Link className="text-ink-2 underline hover:text-ink" href={`/app/payments/${p.id}`} aria-label={`Receipt ${p.receiptNo}`}>Receipt</Link>
                        {canReverse && p.status === "confirmed" && <button className="ml-3 text-ink-3 underline hover:text-overdue" onClick={() => setBack(p)} aria-label={`Reverse receipt ${p.receiptNo}`}>Reverse</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          {data && data.pages > 1 && (
            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm">
              <Button size="sm" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Newer</Button>
              <span className="text-ink-3">Page {data.page} of {data.pages} · {num(data.total)} payments</span>
              <Button size="sm" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Older</Button>
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          {!totals ? (
            <Panel className="p-5 text-sm text-ink-2"><Lock size={18} className="mb-2 text-ink-3" />You can record and look up payments. Totals are for the owner and manager.</Panel>
          ) : data?.totals && (
            <>
              <Panel>
                <PanelHead title={pkr(data.totals.amount)} sub={`${num(data.totals.count)} ${data.totals.count === 1 ? "payment" : "payments"} · ${period}`} />
                <ul className="divide-y divide-line text-sm">
                  {data.totals.byMethod.map((x) => <li key={x.method} className="flex justify-between px-5 py-2.5"><span>{METHOD_LABEL[x.method]} <span className="text-ink-3">· {num(x.count)}</span></span><span className="font-medium">{pkr(x.amount)}</span></li>)}
                  {data.totals.reversedCount > 0 && <li className="flex justify-between px-5 py-2.5 text-ink-3"><span>Reversed, not counted · {num(data.totals.reversedCount)}</span><span className="line-through">{pkr(data.totals.reversedAmount)}</span></li>}
                </ul>
                {(query || method || staff || status) && <p className="border-t border-line px-5 py-2.5 text-xs text-ink-3">Totals are for all of {day ? "this day" : month === "all" ? "your payments" : "this month"}, not just what you searched for.</p>}
              </Panel>
              <Panel>
                <PanelHead title="Cash taken at the desk" sub="By day and person. Match it against the drawer at closing." />
                <ul className="max-h-[420px] divide-y divide-line overflow-auto text-sm">
                  {data.totals.cash.length === 0 && <li className="px-5 py-3 text-ink-3">No cash in this period.</li>}
                  {data.totals.cash.map((c, i, all) => (
                    <li key={`${c.date}${c.staff}${i}`} className="px-5 py-2.5">
                      {all[i - 1]?.date !== c.date && <button className="mb-1 block text-xs font-medium text-ink-3 hover:underline" onClick={() => pick(() => { setMonth(c.date.slice(0, 7)); setDay(c.date); })}>{c.date === today ? "Today" : fmtDate(c.date, { weekday: "short", day: "numeric", month: "short" })}</button>}
                      <span className="flex justify-between"><span>{c.staff} <span className="text-ink-3">· {c.count}</span></span><span className="font-medium">{pkr(c.amount)}</span></span>
                      {c.reversedCount > 0 && <span className="flex justify-between text-xs text-ink-3"><span>{c.reversedCount} reversed</span><span className="line-through">{pkr(c.reversedAmount)}</span></span>}
                    </li>
                  ))}
                </ul>
              </Panel>
            </>
          )}
        </div>
      </div>
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      <ReversePaymentModal payment={back} onClose={() => setBack(null)} />
    </>
  );
}

function AuditView() {
  const canExport = useCan("totals");
  const [q, setQ] = useState("");
  const [trail, setTrail] = useState<number[]>([]); // where each newer page started
  const query = useSettled(q.trim());
  const before = trail.at(-1);
  const params = new URLSearchParams();
  if (before) params.set("before", String(before));
  if (query) params.set("q", query);
  const { data, error, reload } = useApi<AuditPage>(`/api/audit?${params}`);
  return (
    <Panel className="overflow-hidden">
      <PanelHead title="Audit trail" sub="Every change to money, members or door access, with the person's name. It can't be edited."
        action={canExport && <a className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-[10px] border border-line-strong px-3 text-[13px] font-medium hover:bg-chalk" href="/api/export/audit" download><Download size={14} /> Export</a>} />
      <div className="border-b border-line p-3"><input className={inputCls} value={q} onChange={(e) => { setQ(e.target.value); setTrail([]); }} placeholder="Search by person, member or action" aria-label="Search the audit trail" /></div>
      {error && !data ? <Empty title="The audit trail couldn't be loaded" body={error.message} action={<Button onClick={() => reload()}>Try again</Button>} />
        : !data ? <p className="px-5 py-12 text-center text-sm text-ink-3">Loading…</p>
        : data.rows.length === 0 ? <Empty title="Nothing found" />
        : (
          <ul className="divide-y divide-line">
            {data.rows.map((a) => (
              <li key={a.id} className="grid gap-x-4 px-5 py-3 text-sm md:grid-cols-[150px_220px_1fr]">
                <span className="text-ink-3">{fmtDateTime(a.at)}</span>
                <span className="font-medium">{a.action}</span>
                <span className="break-words text-ink-2">{a.detail} <span className="text-ink-3">· {a.actor}</span></span>
              </li>
            ))}
          </ul>
        )}
      {data && (trail.length > 0 || data.next) && (
        <div className="flex justify-between border-t border-line px-4 py-3">
          <Button size="sm" disabled={!trail.length} onClick={() => setTrail(trail.slice(0, -1))}>Newer</Button>
          <Button size="sm" disabled={!data.next} onClick={() => setTrail([...trail, data.next!])}>Older</Button>
        </div>
      )}
    </Panel>
  );
}
