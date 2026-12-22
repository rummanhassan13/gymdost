"use client";
import { Empty, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { AdminLogEntry, AdminOverview } from "@/lib/admin-types";
import { useApi } from "@/lib/api";
import { fmtDateTime, timeAgo } from "@/lib/format";

const JOB: Record<string, string> = { inbox: "Reading screenshots", reminders: "Preparing reminders", summary: "Evening summaries", billing: "GymDost invoices", cleanup: "Tidying up" };

export default function AdminHealth() {
  const { data: o, error } = useApi<AdminOverview>("/api/admin/overview", { refreshInterval: 60_000 });
  const { data: log } = useApi<AdminLogEntry[]>("/api/admin/log");
  return (
    <>
      <PageHead title="Jobs and record" sub={o ? (o.health.lastTick ? `The clock last ran ${timeAgo(o.health.lastTick)}.` : "The clock has never run.") : undefined} />
      <Panel>
        <PanelHead title="Work that happens by itself" />
        {error ? <Empty title={error.message} /> : !o ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : (
          <ul className="divide-y divide-line text-sm">
            {o.health.jobs.map((j) => (
              <li key={j.job} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <span className="min-w-[200px] flex-1"><span className="font-medium">{JOB[j.job] ?? j.job}</span>{j.error && <span className="block text-xs text-overdue">{j.error}</span>}</span>
                <span className="text-xs text-ink-3">{j.startedAt ? `Last run ${timeAgo(j.startedAt)}` : "Never run"}{j.ok === false && ` · last worked ${j.lastOk ? timeAgo(j.lastOk) : "never"}`}{j.failures24 > 0 && ` · failed ${j.failures24} times in 24 hours`}</span>
                <Pill tone={j.ok === false ? "bad" : j.ok ? "ok" : "neutral"}>{j.ok === false ? "Failed" : j.ok ? "Working" : j.startedAt ? "Running" : "Waiting"}</Pill>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel className="mt-4">
        <PanelHead title="What GymDost's team did" sub="Can't be changed or deleted" />
        {!log ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : log.length === 0 ? <Empty title="Nothing yet" /> : (
          <ul className="divide-y divide-line text-sm">{log.map((l) => <li key={l.id} className="px-5 py-3"><span className="font-medium">{l.action}</span>{l.gymName && ` · ${l.gymName}`}{l.detail && <span className="text-ink-2"> · {l.detail}</span>}<span className="block text-xs text-ink-3">{l.adminName} · {fmtDateTime(l.at)}</span></li>)}</ul>
        )}
      </Panel>
    </>
  );
}
