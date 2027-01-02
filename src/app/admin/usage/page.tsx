"use client";
import Link from "next/link";
import { useState } from "react";
import { DayChart } from "@/components/DayChart";
import { Empty, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import type { AdminUsage } from "@/lib/admin-types";
import { useApi } from "@/lib/api";
import { SUB_LABEL } from "@/lib/billing-types";
import { fmtDate, fmtLongDate, num } from "@/lib/format";
import { SOURCES } from "@/lib/leads";
import { PAGE_NAME } from "@/lib/site-visits";

const RANGES = [{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }] as const;

/** A short list of names with a bar for each, longest first. */
function Shares({ rows, empty }: { rows: { name: string; n: number }[]; empty: string }) {
  const most = Math.max(1, ...rows.map((r) => r.n));
  return rows.length === 0 ? <Empty title={empty} /> : (
    <ul className="space-y-3 p-5 text-sm">
      {rows.map((r) => <li key={r.name}><p className="flex justify-between gap-4"><span>{r.name}</span><span className="num font-medium">{num(r.n)}</span></p><div aria-hidden className="mt-1.5 h-1.5 rounded-full bg-chalk"><div className="h-full rounded-full bg-iron-3" style={{ width: `${(r.n / most) * 100}%` }} /></div></li>)}
    </ul>
  );
}

export default function AdminUsagePage() {
  const [range, setRange] = useState<"7" | "30" | "90">("30");
  const { data: u, error } = useApi<AdminUsage>(`/api/admin/usage?days=${range}`);
  if (error) return <Panel><Empty title={error.message} /></Panel>;
  const sum = (k: "visits" | "views" | "signUps" | "demos") => u?.byDay.reduce((a, d) => a + d[k], 0) ?? 0;
  const tiles: [string, string, string][] = u ? [
    ["Website visits", num(sum("visits")), `${num(sum("views"))} pages opened${u.phoneShare === null ? "" : `, ${u.phoneShare}% on a phone`}`],
    ["Demo requests", num(sum("demos")), "Sent with the Book a demo form"],
    ["Sign-ups", num(sum("signUps")), `${num(u.activated)} activated by you`],
    ["First payments", num(u.firstPaid), "Gyms that paid Nafaro for the first time"],
  ] : [];
  return (
    <>
      <PageHead title="Visits and usage" sub="Who finds the website, who signs up, and how much gyms use their dashboard." action={<Tabs value={range} onChange={setRange} items={[...RANGES]} />} />
      {!u ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {tiles.map(([k, v, note]) => <Panel key={k} className="p-4"><p className="text-sm text-ink-3">{k}</p><p className="mt-1 text-[24px] font-semibold leading-tight">{v}</p><p className="mt-1 text-xs text-ink-3">{note}</p></Panel>)}
          </div>
          <Panel className="mt-4">
            <div className="grid gap-8 p-5 lg:grid-cols-2">
              <DayChart title="Website visits" unit={["visit", "visits"]} days={u.byDay.map((d) => ({ day: d.day, n: d.visits }))} />
              <DayChart title="Sign-ups" unit={["sign-up", "sign-ups"]} days={u.byDay.map((d) => ({ day: d.day, n: d.signUps }))} />
            </div>
            <details className="border-t border-line px-5 py-3 text-sm">
              <summary className="cursor-pointer text-ink-2">Every day in numbers</summary>
              <div className="mt-3 max-h-[320px] overflow-auto">
                <table className="num w-full text-left">
                  <thead><tr className="text-xs text-ink-3">{["Day", "Visits", "Pages", "Demo requests", "Sign-ups"].map((h) => <th key={h} className="py-1.5 pr-4 font-medium">{h}</th>)}</tr></thead>
                  <tbody>{[...u.byDay].reverse().map((d) => <tr key={d.day} className="border-t border-line"><td className="py-1.5 pr-4">{fmtDate(d.day)}</td><td>{num(d.visits)}</td><td>{num(d.views)}</td><td>{num(d.demos)}</td><td>{num(d.signUps)}</td></tr>)}</tbody>
                </table>
              </div>
            </details>
            <p className="border-t border-line px-5 py-3 text-xs text-ink-3">{u.since.site ? `Visits are counted since ${fmtLongDate(u.since.site)}.` : "Visits are counted from the first one after this version went online."} A visit is somebody arriving at the website; the same person coming back counts again. Your own visits while signed in here are left out. Google Analytics counts visitors its own way, so its numbers differ.</p>
          </Panel>
          <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
            <Panel><PanelHead title="Where visitors came from" /><Shares empty="No visits yet" rows={u.sources.map((s) => ({ name: SOURCES[s.source] ?? s.source, n: s.n }))} /></Panel>
            <Panel><PanelHead title="Pages they opened" /><Shares empty="No visits yet" rows={u.pages.map((p) => ({ name: PAGE_NAME[p.page] ?? p.page, n: p.n }))} /></Panel>
          </div>
          <Panel className="mt-4 overflow-hidden">
            <PanelHead title="How gyms use the dashboard" sub={`${num(u.openedToday)} opened it today, ${num(u.openedThisWeek)} in the last 7 days`} />
            {u.gyms.length === 0 ? <Empty title="No gyms yet" /> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead><tr className="border-b border-line text-xs text-ink-3">{["Gym", "Days opened", "People", "Last opened", "Members added", "Payments", "Check-ins", "Messages sent"].map((h) => <th key={h} className="px-3 py-2.5 font-medium first:pl-5">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-line">
                    {u.gyms.map((g) => (
                      <tr key={g.id}>
                        <td className="px-3 py-3 pl-5"><Link href={`/admin/gyms/${g.id}`} className="font-medium underline">{g.name}</Link><span className="mt-1 block">{g.paused ? <Pill tone="bad">Paused by us</Pill> : <Pill>{SUB_LABEL[g.status]}</Pill>}</span></td>
                        <td className="num px-3">{num(g.days)} of {u.days}</td><td className="num px-3">{num(g.people)}</td><td className="px-3">{g.last ? fmtDate(g.last) : "Not yet"}</td>
                        {[g.members, g.payments, g.checkIns, g.messages].map((n, i) => <td key={i} className="num px-3">{num(n)}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="border-t border-line px-5 py-3 text-xs text-ink-3">{u.since.gyms ? `Days and people are counted since ${fmtLongDate(u.since.gyms)}.` : "Days and people are counted from the first time a gym opens this version."} Your own team isn&apos;t counted.</p>
          </Panel>
        </>
      )}
    </>
  );
}
