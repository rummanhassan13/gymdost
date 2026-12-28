"use client";

import { Download, KeyRound, Pencil, Plus, ShieldCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { SettingsPhone } from "@/components/phone/screens/Settings";
import { usePhone } from "@/components/phone/use-phone";
import { useCan, useCanDo, useMe } from "@/components/session";
import { EXPORTS, InviteModal, LinkModal, PlanModal, ROLE_RIGHTS, StaffModal, useBusy, useGymForm, visitOpen, type MadeLink } from "@/components/settings";
import { Button, cx, Empty, Field, inputCls, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { SupportVisit } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { ROLE_LABEL, type Plan, type Staff } from "@/lib/types";

const Loading = () => <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p>;
/* ---------- gym profile ---------- */
function GymPanel() {
  const { f, set, write, busy, save, undo, dirty } = useGymForm();
  return (
    <Panel>
      <PanelHead title="Gym" sub="Shown in messages to members and on receipts" />
      <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <fieldset disabled={!write || busy} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Gym name"><input className={inputCls} value={f.name} required minLength={2} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Owner's mobile"><input className={inputCls} inputMode="tel" value={f.ownerPhone ?? ""} onChange={(e) => set({ ownerPhone: e.target.value })} placeholder="0300 1234567" /></Field>
          <Field label="Area"><input className={inputCls} value={f.area} maxLength={80} onChange={(e) => set({ area: e.target.value })} /></Field>
          <Field label="City"><input className={inputCls} value={f.city} maxLength={60} onChange={(e) => set({ city: e.target.value })} /></Field>
          <Field label="Raast ID or account for fees" hint="Members pay here directly. Nafaro never holds your money."><input className={inputCls} value={f.raastId} maxLength={60} onChange={(e) => set({ raastId: e.target.value })} /></Field>
          <Field label="Account title" hint="The name members see before they send money."><input className={inputCls} value={f.accountTitle} maxLength={80} onChange={(e) => set({ accountTitle: e.target.value })} /></Field>
          <Field label="Grace days" hint="How long the door stays open after a fee is due. 0 to 30.">
            <input type="number" min={0} max={30} className={inputCls} value={f.graceDays} onChange={(e) => set({ graceDays: Math.max(0, Math.min(30, Math.trunc(Number(e.target.value)) || 0)) })} />
          </Field>
          <label className="col-span-full flex flex-wrap items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-[#18252b]" checked={f.dailySummary} onChange={(e) => set({ dailySummary: e.target.checked })} />
            Make an evening summary of the day at
            <input type="time" aria-label="Summary time" className="h-8 rounded-md border border-edge px-2" value={f.dailySummaryTime} required onChange={(e) => set({ dailySummaryTime: e.target.value })} />
          </label>
          {write && (
            <div className="col-span-full flex items-center justify-end gap-2">
              {dirty() && <Button type="button" variant="ghost" onClick={() => undo()}>Undo</Button>}
              <Button variant="dark" type="submit" disabled={!dirty()}>{busy ? "Saving…" : "Save"}</Button>
            </div>
          )}
        </fieldset>
      </form>
    </Panel>
  );
}

/* ---------- plans ---------- */
function PlansPanel() {
  const { data: plans, error } = useApi<Plan[]>("/api/plans");
  const write = useCanDo("plans");
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  return (
    <Panel>
      <PanelHead title="Plans" sub="Renewal dates follow each member's own start day" action={write && <Button size="sm" variant="dark" onClick={() => setEdit("new")}><Plus size={15} /> Add</Button>} />
      {error ? <Empty title={error.message} /> : !plans ? <Loading /> : plans.length === 0 ? <Empty title="No plans yet" body="Add one so you can add members." /> : (
        <ul className="divide-y divide-line text-sm">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className={cx(!p.active && "text-ink-3")}>{p.name} {!p.active && <Pill>Not offered</Pill>}{p.members !== undefined && <span className="block text-xs text-ink-3">{p.members} {p.members === 1 ? "member" : "members"}</span>}</span>
              <span className="flex items-center gap-2 text-ink-2">
                {pkr(p.price)} {p.months > 1 && `/ ${p.months} months`}
                {write && <button onClick={() => setEdit(p)} aria-label={`Change ${p.name}`} className="rounded-lg p-1.5 text-ink-3 hover:bg-chalk hover:text-ink"><Pencil size={15} /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <PlanModal key={edit === "new" ? "new" : edit?.id ?? "none"} plan={edit} onClose={() => setEdit(null)} />
    </Panel>
  );
}

/* ---------- staff ---------- */
function StaffPanel() {
  const write = useCanDo("admin");
  const { data: staff, error } = useApi<Staff[]>("/api/staff");
  const [invite, setInvite] = useState(false);
  const [open, setOpen] = useState<Staff | null>(null);
  const [link, setLink] = useState<MadeLink | null>(null);
  return (
    <Panel className="mt-4 overflow-hidden">
      <PanelHead title="Staff and access" sub="Each person has their own login, so the record always shows who did what." action={write && <Button size="sm" variant="dark" onClick={() => setInvite(true)}><UserPlus size={15} /> Invite staff</Button>} />
      {error ? <Empty title={error.message} /> : !staff ? <Loading /> : (
        <ul className="divide-y divide-line text-sm">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="min-w-[180px] flex-1">
                <p className={cx("font-medium", !s.active && "text-ink-3")}>{s.name}</p>
                <p className="text-xs text-ink-3">{[s.phone && displayPhone(s.phone), s.email].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="min-w-[200px] flex-[1.4]"><p>{ROLE_LABEL[s.role]}</p><p className="text-xs text-ink-3">{ROLE_RIGHTS[s.role]}</p></div>
              {s.joined === false ? <Pill tone="warn">Hasn&apos;t opened the invitation</Pill> : !s.active ? <Pill tone="bad">Access off</Pill> : s.twoStep !== undefined && (s.twoStep ? <Pill tone="ok"><KeyRound size={11} /> 2-step on</Pill> : <Pill>2-step off</Pill>)}
              <span className="w-[90px] text-right text-xs text-ink-3">{s.lastActive ? timeAgo(s.lastActive) : ""}</span>
              {write && <Button size="sm" onClick={() => setOpen(s)} aria-label={`Manage ${s.name}`}>Manage</Button>}
            </li>
          ))}
        </ul>
      )}
      <InviteModal open={invite} onClose={() => setInvite(false)} onLink={setLink} />
      <StaffModal key={open?.id ?? "none"} person={open} onClose={() => setOpen(null)} onLink={setLink} />
      <LinkModal link={link} onClose={() => setLink(null)} />
    </Panel>
  );
}

/* ---------- support visits and data ---------- */
function VisitsPanel() {
  const { data: visits } = useApi<SupportVisit[]>("/api/support-visits");
  const [busy, run] = useBusy();
  return (
    <Panel className="mt-4">
      <PanelHead title="Visits by Nafaro support" sub="Our team can look inside your gym to help you, for an hour at a time, with a reason. They can't change anything." />
      {!visits ? <Loading /> : visits.length === 0 ? <p className="px-5 py-4 text-sm text-ink-3">Nobody from Nafaro has looked inside your gym.</p> : (
        <ul className="divide-y divide-line text-sm">
          {visits.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-[200px] flex-1">{v.reason}<span className="block text-xs text-ink-3">{v.adminName} · {fmtDateTime(v.startedAt)}</span></span>
              {visitOpen(v) ? <><Pill tone="warn">Open now</Pill><Button size="sm" disabled={busy} onClick={() => run(() => act(() => api.post(`/api/support-visits/${v.id}/end`), { title: "Visit ended" }))}>End visit</Button></> : <Pill>Over</Pill>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
function DataPanel() {
  const mayExport = useCan("totals"); // support visits can look, not download
  return (
    <Panel className="mt-4">
      <PanelHead title="Your data" action={<Pill tone="ok"><ShieldCheck size={12} /> Yours to take</Pill>} />
      <div className="grid gap-6 p-5 md:grid-cols-[1fr_auto]">
        <ul className="space-y-2 text-sm text-ink-2">
          <li>Your gym&apos;s records are kept separate from every other gym inside the database, not only in the app.</li>
          <li>Fingerprints stay on your machine. Nafaro only receives a member number and the time of each scan.</li>
          <li>You own your data. Download it any time, or ask us to delete it.</li>
        </ul>
        {mayExport && <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
          {EXPORTS.map(([k, label]) => <a key={k} href={`/api/export/${k}`} download className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-paper px-4 text-sm font-medium hover:bg-chalk"><Download size={16} /> {label}</a>)}
        </div>}
      </div>
    </Panel>
  );
}

export default function SettingsPage() {
  return usePhone() ? <SettingsPhone /> : <SettingsWide />;
}
function SettingsWide() {
  const { role } = useMe();
  // Managers look after plans. Everything else here is the owner's.
  if (role === "manager") return <><PageHead title="Settings" sub="Plans and fees. The owner looks after everything else." /><PlansPanel /></>;
  return (
    <>
      <PageHead title="Settings" sub="Gym details, plans, staff access and your data." />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start"><GymPanel /><PlansPanel /></div>
      <StaffPanel />
      {role === "owner" && <VisitsPanel />}
      <DataPanel />
    </>
  );
}
