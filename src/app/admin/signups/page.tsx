"use client";
import Link from "next/link";
import { useState } from "react";
import { ReasonForm } from "@/components/AdminShell";
import { CopyLink, waLink } from "@/components/CopyLink";
import { Button, Empty, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { AdminSignUps, SignUp } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, timeAgo } from "@/lib/format";
import { PRICING } from "@/lib/pricing";

const DAYS = PRICING.trialDays;

/** New gyms wait here. Nobody gets into a dashboard before "Activate" is pressed. */
export default function AdminSignUpsPage() {
  const { data, error } = useApi<AdminSignUps>("/api/admin/signups", { refreshInterval: 60_000 });
  const [doing, setDoing] = useState<{ what: "activate" | "decline"; gym: SignUp } | null>(null);
  const [tell, setTell] = useState<SignUp | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => setDoing(null);
  const send = async (gym: SignUp, body: object, title: string) => {
    setBusy(true);
    const ok = (await act(async () => { await api.post(`/api/admin/signups/${gym.id}`, body); return true; }, { title })) ?? false;
    setBusy(false);
    if (ok) close();
    return ok;
  };
  const row = (s: SignUp) => (
    <li key={s.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
      <div className="min-w-[230px] flex-1">
        <p>{s.approval === "open" ? <Link href={`/admin/gyms/${s.id}`} className="font-medium underline">{s.name}</Link> : <span className="font-medium">{s.name}</span>} {s.askedDemoAt && <Pill tone="info">Asked for a demo</Pill>}</p>
        <p className="text-xs text-ink-3">{[s.area, s.city].filter(Boolean).join(", ") || "No city given"} · signed up {timeAgo(s.createdAt)}, {fmtDateTime(s.createdAt)}</p>
        {s.source && <p className="mt-0.5 break-words text-xs text-ink-3">Came from: {s.source}</p>}
        {s.approval === "declined" && <p className="mt-0.5 text-xs text-ink-2">Why: {s.declinedReason}</p>}
        {s.approval === "open" && s.approvedAt && <p className="mt-0.5 text-xs text-ink-2">Activated {fmtDateTime(s.approvedAt)}</p>}
      </div>
      <div className="min-w-[170px] text-ink-2">
        <p>{s.ownerName}</p>
        {s.ownerPhone && <a href={waLink(s.ownerPhone, `Assalam o Alaikum ${s.ownerName}, Nafaro here. You signed up ${s.name} on our website.`)} target="_blank" rel="noreferrer" className="block font-medium text-ink underline">{displayPhone(s.ownerPhone)}</a>}
        {s.ownerEmail && <a href={`mailto:${s.ownerEmail}`} className="block break-all text-xs underline">{s.ownerEmail}</a>}
      </div>
      {s.approval !== "open" && (
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => setDoing({ what: "activate", gym: s })}>Activate{" "}<span className="sr-only">{s.name}</span></Button>
          {s.approval === "waiting" && <Button onClick={() => setDoing({ what: "decline", gym: s })}>Turn down{" "}<span className="sr-only">{s.name}</span></Button>}
        </div>
      )}
    </li>
  );
  const list = (rows: SignUp[]) => <ul className="divide-y divide-line text-sm">{rows.map(row)}</ul>;
  return (
    <>
      <PageHead title="Sign-ups" sub={`A new gym can't open its dashboard until you activate it. Its ${DAYS} free days start at that moment.`} />
      <Panel className="overflow-hidden">
        <PanelHead title="Waiting for you" />
        {error ? <Empty title={error.message} /> : !data ? <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p> : data.waiting.length === 0 ? <Empty title="Nobody is waiting" body="New sign-ups appear here by themselves." /> : list(data.waiting)}
      </Panel>
      {!!data?.opened.length && <Panel className="mt-4 overflow-hidden"><PanelHead title="Activated" sub="The newest 50" />{list(data.opened)}</Panel>}
      {!!data?.declined.length && <Panel className="mt-4 overflow-hidden"><PanelHead title="Turned down" sub="You can still activate them" />{list(data.declined)}</Panel>}

      <Modal open={doing?.what === "activate"} onClose={close} title={`Activate ${doing?.gym.name ?? ""}?`} width={440}>
        <p className="text-sm text-ink-2">{doing?.gym.ownerName} gets into the dashboard at once, with every feature, and the {DAYS} free days start now.</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button onClick={close}>Not yet</Button>
          <Button variant="primary" disabled={busy} onClick={async () => { const g = doing!.gym; if (await send(g, { action: "activate" }, `${g.name} is open`)) setTell(g); }}>{busy ? "One moment…" : "Start the free days"}</Button>
        </div>
      </Modal>
      <Modal open={doing?.what === "decline"} onClose={close} title={`Turn down ${doing?.gym.name ?? ""}`} width={440}>
        <ReasonForm danger label="Why?" hint="Only your team sees this." button="Turn down" onDone={(reason) => send(doing!.gym, { action: "decline", reason }, "Turned down")}>
          <p className="text-sm text-ink-2">They see that the account wasn&apos;t opened and how to write to you. Nothing is deleted.</p>
        </ReasonForm>
      </Modal>
      <Modal open={!!tell} onClose={() => setTell(null)} title={`Tell ${tell?.ownerName ?? ""}`} width={460}>
        {tell && <div className="space-y-4">
          <p className="text-sm text-ink-2">{tell.ownerEmail && data?.emailReady ? `We're also sending an email to ${tell.ownerEmail}.` : "No email goes out for this one, so let them know yourself."}</p>
          <CopyLink url={`${location.origin}/login`} phone={tell.ownerPhone} message={`Assalam o Alaikum ${tell.ownerName}, ${tell.name} is now open on Nafaro. Your ${DAYS} free days start today. Sign in with your phone number and password:`} />
        </div>}
      </Modal>
    </>
  );
}
