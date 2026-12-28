"use client";
import { waLink } from "@/components/CopyLink";
import { Empty, inputCls, PageHead, Panel, Pill } from "@/components/ui";
import type { Lead } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, fmtDateTime } from "@/lib/format";
import { GYM_SIZES } from "@/lib/leads";

const LABEL: Record<Lead["status"], string> = { new: "New", contacted: "Contacted", won: "Signed up", lost: "Not interested" };

export default function AdminLeads() {
  const { data: leads, error } = useApi<Lead[]>("/api/admin/leads");
  return (
    <>
      <PageHead title="Leads" sub="People who asked for a demo on the website." />
      <Panel className="overflow-hidden">
        {error ? <Empty title={error.message} /> : !leads ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : leads.length === 0 ? <Empty title="No leads yet" body="They appear here when someone fills in the form on the home page." /> : (
          <ul className="divide-y divide-line text-sm">
            {leads.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                <span className="min-w-[220px] flex-1"><span className="font-medium">{l.gym}</span> {l.status === "new" && <Pill tone="warn">New</Pill>}<span className="block text-xs text-ink-3">{[l.name, l.city, l.members && `${GYM_SIZES[l.members]} members`, fmtDateTime(l.createdAt)].filter(Boolean).join(" · ")}</span>{l.note && <span className="mt-1 block text-ink-2">{l.note}</span>}{l.source && <span className="mt-1 block break-words text-xs text-ink-3">Came from: {l.source}</span>}</span>
                {l.email && <a href={`mailto:${l.email}`} className="break-all font-medium underline">{l.email}</a>}
                <a href={waLink(l.phone, `Assalam o Alaikum ${l.name}, Nafaro here. You asked for a demo for ${l.gym} on our website.`)} target="_blank" rel="noreferrer" className="font-medium underline">{displayPhone(l.phone)}</a>
                <select aria-label={`Status of ${l.gym}`} className={`${inputCls} w-[150px]`} value={l.status} onChange={(e) => act(() => api.patch(`/api/admin/leads/${l.id}`, { status: e.target.value }), { title: "Saved" })}>{Object.entries(LABEL).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
