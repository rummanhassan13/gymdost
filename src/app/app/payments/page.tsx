"use client";

import { Download, Lock, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { METHOD_LABEL, MemberDrawer, RecordPaymentModal } from "@/components/gym";
import { Button, Empty, PageHead, Panel, PanelHead, Pill, Tabs, cx } from "@/components/ui";
import { download, toCsv } from "@/lib/csv";
import { addDays, fmtDate, fmtDateTime, pkr, startOfDay } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { PayMethod } from "@/lib/types";

type Range = "today" | "7d" | "month";
type Kind = "all" | "cash" | "digital" | "reversed";

export default function PaymentsPage() {
  const payments = useStore((s) => s.payments);
  const members = useStore((s) => s.members);
  const audit = useStore((s) => s.audit);
  const role = useStore((s) => s.role);
  const [view, setView] = useState<"ledger" | "audit">("ledger");
  const [range, setRange] = useState<Range>("7d");
  const [kind, setKind] = useState<Kind>("all");
  const [pay, setPay] = useState(false);
  const [drawer, setDrawer] = useState<string | null>(null);
  const owner = role === "owner";
  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);

  const from = useMemo(() => {
    const t = startOfDay(new Date());
    if (range === "today") return t;
    if (range === "7d") return addDays(t, -6);
    return new Date(t.getFullYear(), t.getMonth(), 1);
  }, [range]);

  const inRange = useMemo(() => payments.filter((p) => new Date(p.at) >= from).sort((a, b) => b.at.localeCompare(a.at)), [payments, from]);
  const rows = inRange.filter((p) =>
    kind === "all" ? true : kind === "cash" ? p.method === "cash" && p.status === "confirmed" : kind === "digital" ? p.method !== "cash" && p.status === "confirmed" : p.status === "reversed",
  );
  const confirmed = inRange.filter((p) => p.status === "confirmed");
  const byMethod = (["cash", "raast", "wallet", "bank", "card"] as PayMethod[])
    .map((m) => ({ m, total: confirmed.filter((p) => p.method === m).reduce((a, p) => a + p.amount, 0), n: confirmed.filter((p) => p.method === m).length }))
    .filter((x) => x.n > 0);
  const cashByStaff = Object.entries(
    confirmed
      .filter((p) => p.method === "cash")
      .reduce<Record<string, { total: number; n: number }>>((acc, p) => {
        acc[p.recordedBy] ??= { total: 0, n: 0 };
        acc[p.recordedBy].total += p.amount;
        acc[p.recordedBy].n++;
        return acc;
      }, {}),
  ).sort((a, b) => b[1].total - a[1].total);
  const total = confirmed.reduce((a, p) => a + p.amount, 0);

  const exportCsv = () =>
    download(
      `payments-${fmtDate(new Date().toISOString().slice(0, 10), { day: "2-digit", month: "short", year: "numeric" }).replace(/ /g, "-")}.csv`,
      toCsv(
        rows.map((p) => ({
          Date: new Date(p.at).toLocaleString("en-GB"),
          Member: byId.get(p.memberId)?.name,
          "Device ID": byId.get(p.memberId)?.code,
          "Amount (PKR)": p.amount,
          Method: METHOD_LABEL[p.method],
          "Transaction ID": p.ref ?? "",
          "Recorded by": p.recordedBy,
          Status: p.status,
          "Reverse reason": p.reverseReason ?? "",
          "Covers from": p.periodFrom,
          "Covers to": p.periodTo,
        })),
      ),
    );

  return (
    <>
      <PageHead
        title="Payments"
        sub="Every rupee in one ledger. Payments can't be deleted, only reversed by the owner with a reason, so cash at the desk always adds up."
        action={
          <>
            <Button onClick={exportCsv}>
              <Download size={16} /> Export to Excel
            </Button>
            <Button variant="dark" onClick={() => setPay(true)}>
              <Wallet size={16} /> Record payment
            </Button>
          </>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={view} onChange={setView} items={[{ value: "ledger", label: "Ledger" }, { value: "audit", label: "Audit trail" }]} />
        {view === "ledger" && (
          <Tabs value={range} onChange={setRange} items={[{ value: "today", label: "Today" }, { value: "7d", label: "Last 7 days" }, { value: "month", label: "This month" }]} />
        )}
      </div>

      {view === "ledger" ? (
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel className="overflow-hidden">
            <div className="border-b border-line px-4 py-3">
              <Tabs
                value={kind}
                onChange={setKind}
                items={[
                  { value: "all", label: "All" },
                  { value: "cash", label: "Cash" },
                  { value: "digital", label: "Raast, wallet, bank" },
                  { value: "reversed", label: "Reversed" },
                ]}
              />
            </div>
            {rows.length === 0 ? (
              <Empty title="No payments in this view" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-sm">
                  <thead className="text-left text-xs text-ink-3">
                    <tr className="border-b border-line">
                      <th className="px-4 py-2.5 font-medium">When</th>
                      <th className="px-2 py-2.5 font-medium">Member</th>
                      <th className="px-2 py-2.5 text-right font-medium">Amount</th>
                      <th className="px-2 py-2.5 font-medium">Method</th>
                      <th className="px-4 py-2.5 font-medium">Recorded by</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.slice(0, 120).map((p) => {
                      const m = byId.get(p.memberId);
                      return (
                        <tr key={p.id} className="hover:bg-chalk/60">
                          <td className="px-4 py-2.5 text-ink-2">{fmtDateTime(p.at)}</td>
                          <td className="px-2 py-2.5">
                            <button className="font-medium hover:underline" onClick={() => setDrawer(p.memberId)}>
                              {m?.name}
                            </button>
                            {p.status === "reversed" && <p className="text-xs text-overdue">Reversed: {p.reverseReason}</p>}
                          </td>
                          <td className={cx("px-2 py-2.5 text-right font-medium", p.status === "reversed" && "text-ink-3 line-through")}>{owner ? pkr(p.amount) : "•••"}</td>
                          <td className="px-2 py-2.5">
                            {METHOD_LABEL[p.method]}
                            {p.ref && <span className="block text-xs text-ink-3">{p.ref}</span>}
                          </td>
                          <td className="px-4 py-2.5">
                            {p.recordedBy}
                            {p.source === "inbox" && <span className="ml-1.5"><Pill tone="info">From screenshot</Pill></span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="space-y-4">
            {owner ? (
              <>
                <Panel>
                  <PanelHead title={pkr(total)} sub={`${confirmed.length} payments · ${range === "today" ? "today" : range === "7d" ? "last 7 days" : "this month"}`} />
                  <ul className="divide-y divide-line text-sm">
                    {byMethod.map((x) => (
                      <li key={x.m} className="flex justify-between px-5 py-2.5">
                        <span>
                          {METHOD_LABEL[x.m]} <span className="text-ink-3">· {x.n}</span>
                        </span>
                        <span className="font-medium">{pkr(x.total)}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
                <Panel>
                  <PanelHead title="Cash taken at the desk" sub="Match this against the cash drawer at closing" />
                  <ul className="divide-y divide-line text-sm">
                    {cashByStaff.length === 0 && <li className="px-5 py-3 text-ink-3">No cash in this period.</li>}
                    {cashByStaff.map(([name, v]) => (
                      <li key={name} className="flex justify-between px-5 py-2.5">
                        <span>
                          {name} <span className="text-ink-3">· {v.n}</span>
                        </span>
                        <span className="font-medium">{pkr(v.total)}</span>
                      </li>
                    ))}
                  </ul>
                </Panel>
              </>
            ) : (
              <Panel className="p-5 text-sm text-ink-2">
                <Lock size={18} className="mb-2 text-ink-3" />
                Totals and amounts are hidden for receptionists. Switch to the owner view in the sidebar to see them.
              </Panel>
            )}
          </div>
        </div>
      ) : (
        <Panel className="overflow-hidden">
          <PanelHead title="Audit trail" sub="Read-only. Every change to money or door access is recorded with the person's name." />
          <ul className="divide-y divide-line">
            {audit.map((a) => (
              <li key={a.id} className="grid gap-x-4 px-5 py-3 text-sm md:grid-cols-[170px_220px_1fr]">
                <span className="text-ink-3">{fmtDateTime(a.at)}</span>
                <span className="font-medium">{a.action}</span>
                <span className="text-ink-2">
                  {a.detail} <span className="text-ink-3">· {a.actor}</span>
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <RecordPaymentModal open={pay} onClose={() => setPay(false)} />
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
    </>
  );
}
