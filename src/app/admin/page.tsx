"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cx, Empty, inputCls, PageHead, Panel, Pill } from "@/components/ui";
import type { AdminGym, AdminOverview } from "@/lib/admin-types";
import { useApi } from "@/lib/api";
import { SUB_LABEL } from "@/lib/billing-types";
import { displayPhone, fmtDate, num, pkr, timeAgo } from "@/lib/format";
import { PLAN_LABEL } from "@/lib/pricing";

const TONE = { trialing: "info", active: "ok", past_due: "warn", suspended: "bad", cancelled: "neutral" } as const;
const FILTERS = [["all", "All"], ["trialing", "Free trial"], ["active", "Active"], ["past_due", "Payment late"], ["suspended", "Stopped"], ["paused", "Paused by us"], ["cancelled", "Ended"]] as const;

export default function AdminGyms() {
  const { data: o } = useApi<AdminOverview>("/api/admin/overview");
  const [q, setQ] = useState("");
  const [find, setFind] = useState("");
  const [status, setStatus] = useState<string>("all");
  useEffect(() => { const t = setTimeout(() => setFind(q), 250); return () => clearTimeout(t); }, [q]);
  const { data: gyms, error } = useApi<AdminGym[]>(`/api/admin/gyms?status=${status}&q=${encodeURIComponent(find)}`);
  const tiles: [string, string, string][] = o ? [
    ["Monthly income", pkr(o.mrr), "Last invoice of every gym that has paid before and isn't stopped"],
    ["Paying gyms", num(o.paying), o.pastDue ? `${num(o.pastDue)} late with a payment` : "None late"],
    ["Free trials", num(o.trials), `${num(o.trialsEnding)} ${o.trialsEnding === 1 ? "ends" : "end"} within a day`],
    ["Stopped", num(o.stopped), `${num(o.paused)} paused by us`],
  ] : [];
  return (
    <>
      <PageHead title="Gyms" sub={o ? `${num(o.gyms)} in all` : undefined} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([k, v, note]) => <Panel key={k} className="p-4"><p className="text-sm text-ink-3">{k}</p><p className="mt-1 text-[24px] font-semibold leading-tight">{v}</p><p className="mt-1 text-xs text-ink-3">{note}</p></Panel>)}
      </div>
      {!!o?.waitingSignUps && <p role="status" className="mt-4 rounded-[var(--radius-card)] bg-marigold-soft px-5 py-3 text-sm text-due">{o.waitingSignUps === 1 ? "1 new gym waits" : `${num(o.waitingSignUps)} new gyms wait`} for you to activate {o.waitingSignUps === 1 ? "its" : "their"} trial. <Link href="/admin/signups" className="font-medium underline">Open sign-ups</Link></p>}
      <Panel className="mt-4 overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-4">
          <input type="search" aria-label="Search gyms" className={cx(inputCls, "sm:max-w-[320px]")} placeholder="Gym, city, owner or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex flex-wrap gap-1">{FILTERS.map(([v, l]) => <button key={v} aria-pressed={status === v} onClick={() => setStatus(v)} className={cx("h-8 rounded-full px-3 text-[13px]", status === v ? "bg-iron text-white" : "text-ink-2 hover:bg-chalk")}>{l}</button>)}</div>
        </div>
        {error ? <Empty title={error.message} /> : !gyms ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : gyms.length === 0 ? <Empty title="No gyms match" /> : (
          <ul className="divide-y divide-line text-sm">
            {gyms.map((g) => (
              <li key={g.id}>
                <Link href={`/admin/gyms/${g.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 hover:bg-chalk">
                  <span className="min-w-[200px] flex-1"><span className="font-medium">{g.name}</span><span className="block text-xs text-ink-3">{[g.area, g.city].filter(Boolean).join(", ") || "No address"} · joined {fmtDate(g.createdAt)}</span></span>
                  <span className="min-w-[170px] flex-1 text-ink-2">{g.ownerName}<span className="block text-xs text-ink-3">{g.ownerPhone ? displayPhone(g.ownerPhone) : g.ownerEmail}</span></span>
                  <span className="w-[120px] text-ink-2">{num(g.activeMembers)} active<span className="block text-xs text-ink-3">{num(g.members)} members</span></span>
                  <span className="w-[130px] text-ink-2">{PLAN_LABEL[g.plan]}<span className="block text-xs text-ink-3">{g.owed ? `${pkr(g.owed)} unpaid` : g.status === "trialing" ? `until ${fmtDate(g.trialEndsAt)}` : ""}</span></span>
                  <span className="w-[90px] text-xs text-ink-3">{g.lastActivity ? timeAgo(g.lastActivity) : "Never"}</span>
                  {g.paused ? <Pill tone="bad">Paused by us</Pill> : <Pill tone={TONE[g.status]}>{SUB_LABEL[g.status]}</Pill>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
