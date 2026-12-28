"use client";
import { ChevronLeft, ChevronRight, Download, Plus, SlidersHorizontal, Undo2, UserRound, ReceiptText } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { Button, cx, Modal, Tabs } from "@/components/ui";
import { todayIn } from "@/lib/dates";
import { by, fmtDate, fmtDateTime, fmtTime, num, pkr } from "@/lib/format";
import type { AuditPage, LedgerRow, LedgerTotals } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/types";
import { MemberDrawer } from "../../gym";
import { monthName, useAudit, useLedger, useSeesTotals, type LedgerState } from "../../ledger";
import { RecordPaymentModal, ReversePaymentModal } from "../../payments";
import { useCan, useCanDo, useGym, useToday } from "../../session";
import { AppHeader, BarButton, Chips, Group, IconTile, Nothing, Row, SearchBar, Waiting } from "../kit";
import { METHOD_ICON } from "../MethodPick";
import { Foot, useLeaveSheet } from "../sheet";

const dayName = (d: string, today: string) => (d === today ? "Today" : fmtDate(d, { weekday: "short", day: "numeric", month: "long", ...(d.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}) }));
const count = (n: number) => `${num(n)} ${n === 1 ? "payment" : "payments"}`;

export function PaymentsPhone() {
  const totals = useSeesTotals(), canPay = useCanDo("payments"), canExport = useCan("totals");
  const [view, setView] = useState<"ledger" | "audit">("ledger");
  const [pay, setPay] = useState(false), [split, setSplit] = useState(false);
  const l = useLedger();
  const audit = view === "audit" && totals, sum = l.data?.totals;
  return (
    <>
      <AppHeader title="Payments" sub={totals ? "Payments can't be deleted, only reversed by the owner with a reason." : "You can record and look up payments. Totals are for the owner and manager."}
        action={<>
          {canExport && <a href={audit ? "/api/export/audit" : l.exportHref} download aria-label={audit ? "Export the audit trail" : "Export to Excel"} className="flex size-11 items-center justify-center rounded-full active:bg-white/15"><Download size={21} aria-hidden /></a>}
          {canPay && <BarButton label="Record payment" onClick={() => setPay(true)}><Plus size={25} /></BarButton>}
        </>}>
        {!audit && (
          <div className="mt-5">
            <div className="-mx-2 flex h-12 items-center justify-between">
              {l.month === "all" ? <span className="px-2 text-[17px] font-semibold" aria-live="polite">{l.period}</span> : (
                <>
                  <BarButton label="Earlier month" onClick={() => l.move(-1)}><ChevronLeft size={24} /></BarButton>
                  <span className="text-[17px] font-semibold" aria-live="polite">{monthName(l.month)}</span>
                  <BarButton label="Later month" disabled={l.month >= l.thisMonth} onClick={() => l.move(1)}><ChevronRight size={24} /></BarButton>
                </>
              )}
            </div>
            {totals && (
              <button type="button" disabled={!sum} onClick={() => setSplit(true)} className="mt-1 block w-full rounded-[16px] bg-white/8 p-4 text-left transition-colors active:bg-white/15">
                <span className={cx("block break-words font-display text-[34px] font-extrabold leading-none tracking-[-0.03em] transition-opacity", l.loading && "opacity-40")}>{sum ? pkr(sum.amount) : "PKR …"}</span>
                <span className="mt-2.5 flex items-center justify-between gap-3 text-[14px]">
                  <span className="min-w-0 text-white/65">{l.day ? l.period : l.month === "all" ? "In all" : "Collected"}{sum && !l.loading && ` · ${count(sum.count)}`}</span>
                  <span className="flex shrink-0 items-center font-medium text-marigold">Cash and methods <ChevronRight size={16} aria-hidden /></span>
                </span>
              </button>
            )}
          </div>
        )}
      </AppHeader>
      {totals && <div className="mb-4"><Tabs value={view} onChange={setView} items={[{ value: "ledger", label: "Ledger" }, { value: "audit", label: "Audit trail" }]} /></div>}
      {audit ? <AuditList /> : <LedgerList l={l} />}
      <RecordPaymentModal open={pay} onClose={() => setPay(false)} />
      <Modal open={split && !!sum} onClose={() => setSplit(false)} title={l.period}>{sum && <Split t={sum} l={l} onDay={(d) => { l.showDay(d); setSplit(false); }} />}</Modal>
    </>
  );
}

/* ---------- the ledger ---------- */
function LedgerList({ l }: { l: LedgerState }) {
  const { data, today } = l, { timezone } = useGym();
  const [filters, setFilters] = useState(false);
  const [open, setOpen] = useState<LedgerRow | null>(null);
  const on = [l.method, l.staff, l.status].filter(Boolean).length;
  const groups: { date: string; rows: LedgerRow[] }[] = [];
  for (const p of data?.rows ?? []) {
    const date = todayIn(timezone, new Date(p.paidAt));
    if (groups.at(-1)?.date === date) groups.at(-1)!.rows.push(p); else groups.push({ date, rows: [p] });
  }
  const turn = (page: number) => { l.setPage(page); window.scrollTo({ top: 0 }); };
  return (
    <>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1"><SearchBar value={l.q} onChange={l.setQ} label="Search payments" placeholder="Name, receipt or ID" /></div>
        <button type="button" onClick={() => setFilters(true)} aria-label={on ? `Filters, ${on} on` : "Filters"} className={cx("relative flex size-12 shrink-0 items-center justify-center rounded-[14px] transition-colors", on ? "bg-iron text-white" : "bg-paper text-ink active:bg-line")}>
          <SlidersHorizontal size={20} aria-hidden />
          {on > 0 && <span aria-hidden className="num absolute -right-1.5 -top-1.5 flex size-[22px] items-center justify-center rounded-full bg-marigold text-[13px] font-bold text-iron ring-2 ring-chalk">{on}</span>}
        </button>
      </div>
      <Chips label="Period" value={l.day ?? (l.month === "all" ? "all" : "month")} onChange={(v) => (v === "month" ? l.showMonth(l.month === "all" ? l.thisMonth : l.month) : v === "all" ? l.showMonth("all") : l.showDay(v))}
        items={[{ value: "month", label: "Whole month" }, { value: today, label: "Today" }, ...(l.day && l.day !== today ? [{ value: l.day, label: l.period }] : []), { value: "all", label: "All months" }]} />

      {l.error && !data ? <Nothing title="The ledger couldn't be loaded" body={l.error.message} action={<Button onClick={() => l.reload()}>Try again</Button>} />
        : !data ? <Waiting />
        : data.rows.length === 0 ? (
          <Nothing title={l.filtered ? "No payments match" : "No payments in this month"} body={l.filtered ? "Try fewer filters, or search all months." : l.month === l.thisMonth ? "Payments show here as soon as they're recorded." : undefined}
            action={on > 0 && <Button onClick={() => { l.setMethod(""); l.setStaff(""); l.setStatus(""); }}>Clear the filters</Button>} />
        ) : (
          <div className={cx("transition-opacity", l.loading && "opacity-50")}>
            {groups.map((g) => {
              const total = !l.narrowed && data.totals?.days.find((d) => d.date === g.date);
              return (
                <Group key={g.date} title={dayName(g.date, today)} action={total && <span className="num text-[16px] font-semibold text-ink-2">{pkr(total.amount)}</span>}>
                  {g.rows.map((p) => <PaymentRow key={p.id} p={p} onClick={() => setOpen(p)} />)}
                </Group>
              );
            })}
            {data.pages > 1 && (
              <div className="flex items-center justify-between gap-3 pb-2 text-[14px]">
                <Button disabled={data.page <= 1} onClick={() => turn(data.page - 1)}>Newer</Button>
                <span className="text-center leading-snug text-ink-3">Page {data.page} of {data.pages}<span className="block">{count(data.total)}</span></span>
                <Button disabled={data.page >= data.pages} onClick={() => turn(data.page + 1)}>Older</Button>
              </div>
            )}
          </div>
        )}

      <Modal open={filters} onClose={() => setFilters(false)} title="Filters"><Filters l={l} on={on} /></Modal>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Receipt ${open.receiptNo}` : ""}>
        {open && <OnePayment p={open} onMember={() => { l.setDrawer(open.memberId); setOpen(null); }} onReverse={l.canReverse && open.status === "confirmed" ? () => { l.setBack(open); setOpen(null); } : undefined} />}
      </Modal>
      <MemberDrawer memberId={l.drawer} onClose={() => l.setDrawer(null)} />
      <ReversePaymentModal payment={l.back} onClose={() => l.setBack(null)} />
    </>
  );
}

/** What is unusual about a payment, if anything. */
const oddity = (p: LedgerRow) => p.status === "reversed" ? { tone: "text-overdue", text: "Reversed" } : p.discount > 0 ? { tone: "text-due", text: `Accepted ${pkr(p.discount)} short` } : p.cycles === 0 ? { tone: "text-due", text: "Part payment" } : null;

function PaymentRow({ p, onClick }: { p: LedgerRow; onClick: () => void }) {
  const Icon = METHOD_ICON[p.method], odd = oddity(p), gone = p.status === "reversed";
  return (
    <Row onClick={onClick} chevron={false} lead={<IconTile><Icon size={20} className={gone ? "text-ink-3" : undefined} /></IconTile>} title={p.memberName}
      sub={<>{METHOD_LABEL[p.method]} · {fmtTime(p.paidAt)} · {p.recordedName}{odd && <span className={cx("block font-medium", odd.tone)}>{odd.text}</span>}</>}
      trail={<><span className={cx("num block text-[16px] font-semibold", gone && "text-ink-3 line-through")}>{pkr(p.amount)}</span><span className="block text-[13px] text-ink-3">No. {p.receiptNo}</span></>} />
  );
}

function OnePayment({ p, onMember, onReverse }: { p: LedgerRow; onMember: () => void; onReverse?: () => void }) {
  const line = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-5 py-2.5"><dt className="shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 break-words text-right font-medium">{v}</dd></div>;
  return (
    <div className="pb-2">
      <p className={cx("font-display text-[36px] font-extrabold leading-none tracking-[-0.03em]", p.status === "reversed" && "text-ink-3 line-through")}>{pkr(p.amount)}</p>
      <p className="mt-2 text-[17px] font-medium leading-snug">{p.memberName}</p>
      {p.status === "reversed" ? <p className="mt-3 rounded-[14px] bg-overdue-soft px-3.5 py-3 text-[15px] leading-snug text-overdue">Reversed{by(p.reversedName)} on {fmtDate(p.reversedAt!)}: {p.reverseReason}</p>
        : p.discount > 0 ? <p className="mt-3 rounded-[14px] bg-due-soft px-3.5 py-3 text-[15px] text-due">Accepted {pkr(p.discount)} short</p>
        : p.cycles === 0 && <p className="mt-3 rounded-[14px] bg-due-soft px-3.5 py-3 text-[15px] text-due">Part payment</p>}
      <dl className="mt-3 divide-y divide-line text-[15px] leading-snug">
        {line("Paid by", METHOD_LABEL[p.method])}
        {p.ref && line("Transaction ID", <span className="break-all">{p.ref}</span>)}
        {line("Paid on", fmtDateTime(p.paidAt))}
        {line("Recorded by", <>{p.recordedName}{p.source !== "desk" && ` (${p.source === "inbox" ? "Screenshot" : "Import"})`}</>)}
        {fmtDate(p.recordedAt) !== fmtDate(p.paidAt) && line("Entered", fmtDate(p.recordedAt))}
      </dl>
      <div className="-mx-4 mt-3 divide-y divide-line border-t border-line">
        <Row href={`/app/payments/${p.id}`} lead={<IconTile><ReceiptText size={20} /></IconTile>} title="Open the receipt" sub="To share or print" />
        <Row onClick={onMember} lead={<IconTile><UserRound size={20} /></IconTile>} title="Open the member" />
      </div>
      {onReverse && <Button variant="danger" className="mt-6 w-full" aria-label={`Reverse receipt ${p.receiptNo}`} onClick={onReverse}><Undo2 size={18} aria-hidden /> Reverse this payment</Button>}
    </div>
  );
}

function Choices({ label, value, onChange, items }: { label: string; value: string; onChange: (v: string) => void; items: [string, string][] }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-[15px] font-bold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {items.map(([k, text]) => (
          <label key={k} className={cx("relative flex h-11 max-w-full cursor-pointer items-center rounded-full px-4 text-[15px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink", value === k ? "bg-iron text-white" : "bg-chalk text-ink-2 active:bg-line")}>
            <input type="radio" name={name} checked={value === k} onChange={() => onChange(k)} className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0" /><span className="truncate">{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Filters({ l, on }: { l: LedgerState; on: number }) {
  const leave = useLeaveSheet();
  return (
    <div className="space-y-6">
      <Choices label="Method" value={l.method} onChange={l.setMethod} items={[["", "Any method"], ...Object.entries(METHOD_LABEL), ["digital", "Everything except cash"]]} />
      <Choices label="Recorded by" value={l.staff} onChange={l.setStaff} items={[["", "Anyone"], ...(l.data?.staff ?? []).map((s) => [s.id, s.name] as [string, string])]} />
      <Choices label="Status" value={l.status} onChange={l.setStatus} items={[["", "All payments"], ["confirmed", "Confirmed"], ["reversed", "Reversed"]]} />
      <Foot>
        <Button size="lg" className="!flex-none" disabled={!on} onClick={() => { l.setMethod(""); l.setStaff(""); l.setStatus(""); }}>Clear</Button>
        <Button variant="primary" size="lg" onClick={() => leave?.()}>{l.data && !l.loading ? `Show ${count(l.data.total)}` : "Show payments"}</Button>
      </Foot>
    </div>
  );
}

/** How it was paid, and the cash each person took: to count the drawer against at closing. */
function Split({ t, l, onDay }: { t: LedgerTotals; l: LedgerState; onDay: (d: string) => void }) {
  return (
    <div className="space-y-6 text-[16px]">
      <section>
        <p className="font-display text-[32px] font-extrabold leading-none tracking-[-0.03em]">{pkr(t.amount)}</p>
        <p className="mt-1.5 text-[15px] text-ink-3">{count(t.count)}</p>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {t.byMethod.map((x) => <li key={x.method} className="flex justify-between gap-3 py-3"><span>{METHOD_LABEL[x.method]} <span className="text-ink-3">· {num(x.count)}</span></span><span className="num font-semibold">{pkr(x.amount)}</span></li>)}
          {t.reversedCount > 0 && <li className="flex justify-between gap-3 py-3 text-ink-3"><span>Reversed, not counted · {num(t.reversedCount)}</span><span className="num line-through">{pkr(t.reversedAmount)}</span></li>}
        </ul>
        {l.narrowed && <p className="mt-2.5 text-[14px] leading-snug text-ink-3">Totals are for all of {l.day ? "this day" : l.month === "all" ? "your payments" : "this month"}, not just what you searched for.</p>}
      </section>
      <section>
        <h3 className="text-[18px] font-bold">Cash taken at the desk</h3>
        <p className="mt-0.5 text-[15px] leading-snug text-ink-3">By day and person. Match it against the drawer at closing.</p>
        {t.cash.length === 0 && <p className="mt-3 text-[15px] text-ink-3">No cash in this period.</p>}
        <ul className="mt-2">
          {t.cash.map((c, i, all) => (
            <li key={`${c.date}${c.staff}${i}`}>
              {all[i - 1]?.date !== c.date && <button type="button" className="mt-2 flex h-11 w-full items-center justify-between border-b border-line text-left text-[14px] font-semibold text-ink-3" onClick={() => onDay(c.date)}>{dayName(c.date, l.today)} <ChevronRight size={16} aria-hidden /></button>}
              <span className="flex justify-between gap-3 pt-2.5"><span className="min-w-0 break-words">{c.staff} <span className="text-ink-3">· {c.count}</span></span><span className="num shrink-0 font-semibold">{pkr(c.amount)}</span></span>
              {c.reversedCount > 0 && <span className="flex justify-between text-[14px] text-ink-3"><span>{c.reversedCount} reversed</span><span className="line-through">{pkr(c.reversedAmount)}</span></span>}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/* ---------- the audit trail ---------- */
function AuditList() {
  const today = useToday(), { timezone } = useGym();
  const a = useAudit();
  const groups: { date: string; rows: AuditPage["rows"] }[] = [];
  for (const x of a.data?.rows ?? []) {
    const date = todayIn(timezone, new Date(x.at));
    if (groups.at(-1)?.date === date) groups.at(-1)!.rows.push(x); else groups.push({ date, rows: [x] });
  }
  const turn = (go: (() => void) | null) => { go?.(); window.scrollTo({ top: 0 }); };
  return (
    <>
      <p className="mb-3 px-1 text-[15px] leading-snug text-ink-3">Every change to money, members or door access, with the person&apos;s name. It can&apos;t be edited.</p>
      <SearchBar value={a.q} onChange={a.setQ} label="Search the audit trail" placeholder="Person, member or action" />
      {a.error && !a.data ? <Nothing title="The audit trail couldn't be loaded" body={a.error.message} action={<Button onClick={() => a.reload()}>Try again</Button>} />
        : !a.data ? <Waiting />
        : a.data.rows.length === 0 ? <Nothing title="Nothing found" />
        : groups.map((g) => (
          <Group key={g.date} title={dayName(g.date, today)}>
            {g.rows.map((x) => (
              <div key={x.id} className="px-4 py-3.5">
                <p className="text-[16px] font-semibold leading-snug">{x.action}</p>
                <p className="mt-0.5 break-words text-[15px] leading-snug text-ink-2">{x.detail}</p>
                <p className="mt-1 text-[14px] text-ink-3">{x.actor} · {fmtTime(x.at)}</p>
              </div>
            ))}
          </Group>
        ))}
      {a.data && (a.newer || a.older) && (
        <div className="flex justify-between pb-2">
          <Button disabled={!a.newer} onClick={() => turn(a.newer)}>Newer</Button>
          <Button disabled={!a.older} onClick={() => turn(a.older)}>Older</Button>
        </div>
      )}
    </>
  );
}
