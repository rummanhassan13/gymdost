"use client";
import { Empty, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { AdminLogEntry, AdminOverview } from "@/lib/admin-types";
import { useApi } from "@/lib/api";
import { fmtDateTime, timeAgo } from "@/lib/format";

const JOB: Record<string, string> = { inbox: "Reading screenshots", reminders: "Preparing reminders", summary: "Evening summaries", billing: "Nafaro invoices", cleanup: "Tidying up" };

const SERVICE = { chat: "AI answers in the website's chat", receipts: "AI reading of receipts", email: "Emails" };
const OFF = { chat: "Off: the written answers are used. Needs ANTHROPIC_API_KEY or CHAT_API_KEY.", receipts: "Off: the free reader is used. Needs ANTHROPIC_API_KEY.", email: "Off: nothing is sent. Needs RESEND_API_KEY and EMAIL_FROM." };
/** What usually stands behind a refusal, in words that say what to do. */
const reason = (id: keyof typeof SERVICE, why: string) =>
  why === "answered 401" ? "The key isn't accepted. Make a new one and put it in the settings."
  : why === "answered 403" && id === "email" ? "Resend refused the sender. Check that the domain in EMAIL_FROM is verified there."
  : (why === "answered 400" || why === "answered 402") && id !== "email" ? "Claude refused the request. Check that the account has credit."
  : why === "answered 429" ? "Too many calls, or the plan's limit is used up." : `It ${why}.`;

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
      {o && <Panel className="mt-4">
        <PanelHead title="AI and email" sub="The last call since the site was last started" />
        <ul className="divide-y divide-line text-sm">
          {o.services.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-[200px] flex-1"><span className="font-medium">{SERVICE[s.id]}</span>{!s.on ? <span className="block text-xs text-ink-3">{OFF[s.id]}</span> : s.last && !s.last.ok && <span className="block text-xs text-overdue">{reason(s.id, s.last.why)}</span>}</span>
              {s.on && <span className="text-xs text-ink-3">{s.last ? `Last used ${timeAgo(s.last.at)}` : "Not used yet"}</span>}
              <Pill tone={!s.on ? "neutral" : !s.last ? "neutral" : s.last.ok ? "ok" : "bad"}>{!s.on ? "Off" : !s.last ? "On" : s.last.ok ? "Working" : "Failed"}</Pill>
            </li>
          ))}
        </ul>
      </Panel>}
      <Panel className="mt-4">
        <PanelHead title="What Nafaro's team did" sub="Can't be changed or deleted" />
        {!log ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : log.length === 0 ? <Empty title="Nothing yet" /> : (
          <ul className="divide-y divide-line text-sm">{log.map((l) => <li key={l.id} className="px-5 py-3"><span className="font-medium">{l.action}</span>{l.gymName && ` · ${l.gymName}`}{l.detail && <span className="text-ink-2"> · {l.detail}</span>}<span className="block text-xs text-ink-3">{l.adminName} · {fmtDateTime(l.at)}</span></li>)}</ul>
        )}
      </Panel>
    </>
  );
}
