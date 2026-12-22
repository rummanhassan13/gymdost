"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ReasonForm } from "@/components/AdminShell";
import { CopyLink } from "@/components/CopyLink";
import { InvoiceActions } from "@/components/InvoiceActions";
import { Button, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { AdminGymDetail } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { INVOICE_LABEL, SUB_LABEL } from "@/lib/billing-types";
import { displayPhone, fmtDate, fmtDateTime, fmtLongDate, num, pkr, timeAgo } from "@/lib/format";
import { PLAN_LABEL } from "@/lib/pricing";
import { ROLE_LABEL } from "@/lib/types";

type Doing = "visit" | "extend" | "pause" | "reopen" | { reset: AdminGymDetail["staff"][number] } | null;

export default function AdminGym() {
  const { id } = useParams<{ id: string }>();
  const { data: g, error } = useApi<AdminGymDetail>(`/api/admin/gyms/${id}`);
  const [doing, setDoing] = useState<Doing>(null);
  const [days, setDays] = useState(7);
  const [link, setLink] = useState<{ url: string; name: string; phone: string | null } | null>(null);
  if (error) return <Panel><Empty title={error.message} /></Panel>;
  if (!g) return <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p>;
  const close = () => setDoing(null);
  const action = async (body: object, title: string) => { if (await act(() => api.post(`/api/admin/gyms/${id}/action`, body), { title })) close(); };
  const reset = doing && typeof doing === "object" ? doing.reset : null;
  const facts: [string, string][] = [
    ["Plan", `${PLAN_LABEL[g.plan]}${g.nextPlan ? `, ${PLAN_LABEL[g.nextPlan]} next` : ""}`],
    ["Active members", num(g.activeNow)],
    [g.currentPeriodEnd ? "Next invoice" : "Free trial ends", fmtLongDate(g.currentPeriodEnd ?? g.trialEndsAt)],
    ["Unpaid", g.owed ? pkr(g.owed) : "Nothing"],
    ["Last activity", g.lastActivity ? timeAgo(g.lastActivity) : "Never"],
    ["Joined", fmtLongDate(g.createdAt)],
  ];
  return (
    <>
      <Link href="/admin" className="mb-3 inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={15} /> Gyms</Link>
      <PageHead title={g.name} sub={[g.area, g.city].filter(Boolean).join(", ")} action={
        <>
          <Button variant="dark" onClick={() => setDoing("visit")}>Look inside</Button>
          {!g.paidEver && <Button onClick={() => setDoing("extend")}>Extend trial</Button>}
          {g.paused ? <Button onClick={() => setDoing("reopen")}>Open again</Button> : <Button variant="danger" onClick={() => setDoing("pause")}>Pause gym</Button>}
        </>
      } />
      <Panel className="p-5">
        <div className="flex flex-wrap gap-2">
          <Pill>{SUB_LABEL[g.status]}</Pill>{g.paused && <Pill tone="bad">Paused by us: {g.suspendedReason}</Pill>}{g.cancelAtPeriodEnd && <Pill tone="warn">Cancelling{g.cancelReason && `: ${g.cancelReason}`}</Pill>}
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-4 text-sm md:grid-cols-3 lg:grid-cols-6">{facts.map(([k, v]) => <div key={k}><dt className="text-ink-3">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>
      </Panel>
      <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
        <Panel>
          <PanelHead title="People" />
          <ul className="divide-y divide-line text-sm">
            {g.staff.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3">
                <span className="min-w-[180px] flex-1"><span className="font-medium">{s.name}</span> {!s.active && <Pill>{s.joined ? "Access off" : "Invited"}</Pill>}<span className="block text-xs text-ink-3">{ROLE_LABEL[s.role]} · {[s.phone && displayPhone(s.phone), s.email].filter(Boolean).join(" · ")}</span></span>
                <span className="text-xs text-ink-3">{s.lastActive ? timeAgo(s.lastActive) : "Never signed in"}</span>
                {s.role === "owner" && s.active && !(s.email && g.emailReady) && <Button size="sm" onClick={() => setDoing({ reset: s })}>Password link</Button>}
              </li>
            ))}
          </ul>
        </Panel>
        <Panel>
          <PanelHead title="Invoices" />
          {g.invoices.length === 0 ? <Empty title="None yet" /> : (
            <ul className="divide-y divide-line text-sm">
              {g.invoices.map((i) => (
                <li key={i.id} className="space-y-2 px-5 py-3">
                  <p className="flex flex-wrap items-center justify-between gap-2"><span><span className="font-medium">{pkr(i.amount)}</span> · {i.number} · {fmtDate(i.periodStart)}{i.ref && <span className="text-ink-3"> · {i.ref}</span>}</span><Pill tone={i.status === "paid" ? "ok" : i.status === "void" ? "neutral" : "warn"}>{INVOICE_LABEL[i.status]}</Pill></p>
                  {i.note && <p className="text-xs text-ink-3">{i.note}</p>}
                  <InvoiceActions invoice={i} gym={g.name} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <PanelHead title="Door machines" />
          {g.devices.length === 0 ? <Empty title="None" /> : <ul className="divide-y divide-line text-sm">{g.devices.map((d, n) => <li key={n} className="flex justify-between px-5 py-3"><span>{d.name} <span className="text-ink-3">{d.model}</span></span><span className="text-xs text-ink-3">{!d.active ? "Off" : d.lastSeenAt ? `Seen ${timeAgo(d.lastSeenAt)}` : "Never connected"}</span></li>)}</ul>}
        </Panel>
        <Panel>
          <PanelHead title="What we did here" sub="The owner sees this in their own record too" />
          {g.log.length === 0 ? <Empty title="Nothing yet" /> : <ul className="divide-y divide-line text-sm">{g.log.map((l) => <li key={l.id} className="px-5 py-3">{l.action}{l.detail && <span className="text-ink-2"> · {l.detail}</span>}<span className="block text-xs text-ink-3">{l.adminName} · {fmtDateTime(l.at)}</span></li>)}</ul>}
        </Panel>
      </div>

      <Modal open={doing === "visit"} onClose={close} title={`Look inside ${g.name}`} width={460}>
        <ReasonForm label="Why do you need to look?" hint="The owner sees this reason." button="Start the visit" onDone={async (reason) => { if (await act(() => api.post(`/api/admin/gyms/${id}/visit`, { reason }))) location.href = "/app"; }}>
          <p className="text-sm text-ink-2">You can see everything for one hour and change nothing. The owner sees the visit in Settings and can end it.</p>
        </ReasonForm>
      </Modal>
      <Modal open={doing === "extend"} onClose={close} title="Extend the free trial" width={420}>
        <ReasonForm label="Why?" button={`Add ${days} days`} onDone={(reason) => action({ action: "extend_trial", days, reason }, "Free trial extended")}>
          <Field label="Days" hint="Counts from the end of the trial, or from now if it's over. An unpaid invoice is cancelled."><input type="number" min={1} max={60} className={inputCls} value={days} onChange={(e) => setDays(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} /></Field>
        </ReasonForm>
      </Modal>
      <Modal open={doing === "pause"} onClose={close} title={`Pause ${g.name}`} width={460}>
        <ReasonForm danger label="Why?" hint="The owner sees this reason." button="Pause this gym" onDone={(reason) => action({ action: "pause", reason }, "Gym paused")}>
          <p className="text-sm text-ink-2">Use this for misuse, not for late payment: that happens by itself. The gym can only look and export, isn&apos;t billed, and its door keeps letting in members who were paid up.</p>
        </ReasonForm>
      </Modal>
      <Modal open={doing === "reopen"} onClose={close} title={`Open ${g.name} again`} width={420}>
        <ReasonForm label="What changed?" button="Open again" onDone={(reason) => action({ action: "reopen", reason }, "Gym is open again")} />
      </Modal>
      <Modal open={!!reset} onClose={close} title={`Password link for ${reset?.name ?? ""}`} width={480}>
        <ReasonForm label="How did you check it's really them?" hint="For example: called back on the number in this account. The owner sees this." button="Make the link" onDone={async (reason) => {
          const r = await act(() => api.post<{ url: string }>(`/api/admin/gyms/${id}/reset-link`, { staffId: reset!.id, reason }));
          if (r) { setLink({ url: r.url, name: reset!.name, phone: reset!.phone }); close(); }
        }}>
          <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">Whoever opens this link owns the gym&apos;s account. Send it only to the number already in the account{reset?.phone ? `, ${displayPhone(reset.phone)}` : ""}, never to a new one someone gives you.</p>
          {reset?.twoStep && <p className="text-sm text-ink-2">They have 2-step login on, so they&apos;ll still need a code from their phone or a recovery code.</p>}
        </ReasonForm>
      </Modal>
      <Modal open={!!link} onClose={() => setLink(null)} title="Password link" width={460}>
        {link && <div className="space-y-4"><p className="text-sm text-ink-2">Works once, for 1 hour. It isn&apos;t shown again.</p><CopyLink url={link.url} phone={link.phone} message={`Assalam o Alaikum ${link.name}, open this link within an hour to set a new GymDost password:`} /></div>}
      </Modal>
    </>
  );
}
