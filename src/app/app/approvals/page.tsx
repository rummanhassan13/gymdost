"use client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { useCan, useCanWrite, useToday } from "@/components/session";
import { Avatar, Button, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill, StatusBadge } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import { fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { requestEffect, requestTitle } from "@/lib/members";
import { type Approval, METHOD_LABEL } from "@/lib/types";

export default function ApprovalsPage() {
  const today = useToday();
  const boss = useCan("override");
  const receptionist = useCan("members") && !boss;
  const canWrite = useCanWrite();
  const { data, error, reload } = useApi<Approval[]>("/api/approvals", { refreshInterval: 30_000 });
  const [drawer, setDrawer] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Approval | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const open = data?.filter((a) => a.status === "pending") ?? [];
  const done = data?.filter((a) => a.status !== "pending") ?? [];

  const decide = async (a: Approval, decision: "approve" | "reject", note = "") => {
    setBusy(a.id);
    const ok = await act(() => api.post(`/api/approvals/${a.id}`, { decision, note }), decision === "approve" ? { title: `Approved for ${a.memberName}`, body: `${requestTitle(a)}. It's done.` } : { title: "Request rejected", body: "Nothing was changed for the member." });
    if (!ok) void reload(); // someone else may have answered it
    setBusy(null);
    return !!ok;
  };

  return (
    <>
      <PageHead title="Requests" sub={receptionist ? "What you asked the owner or manager for, and what they said." : "When the desk needs a yes to freeze, extend, let someone in or take less than the fee, it lands here."} />
      {!data ? (
        <Panel>{error ? <Empty title="Requests couldn't be loaded" body={error.message} action={<Button onClick={() => reload()}>Try again</Button>} /> : <p className="py-12 text-center text-sm text-ink-3">Loading…</p>}</Panel>
      ) : (
        <div className="grid gap-4">
          <Panel>
            <PanelHead title={<>{receptionist ? "Waiting for an answer" : "Waiting for you"} <span className="text-ink-3">{open.length}</span></>} />
            {open.length === 0 ? <Empty title="Nothing is waiting" body={receptionist ? "To ask for something, open a member and choose Freeze, Extend or Let in." : "New requests from the desk show up here and in the menu."} /> : (
              <ul className="divide-y divide-line">
                {open.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-start gap-4 px-5 py-4" aria-label={`${requestTitle(a)}, ${a.memberName}`}>
                    <Avatar name={a.memberName} size={36} />
                    <div className="min-w-[220px] flex-1">
                      <p className="font-medium">{requestTitle(a)}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm">
                        <button className="underline" onClick={() => setDrawer(a.memberId)}>{a.memberName}</button>
                        {a.memberStatus && <StatusBadge status={a.memberStatus} />}
                      </p>
                      <p className="mt-2 text-sm">“{a.reason}”</p>
                      <p className="mt-1 text-xs text-ink-3">Asked by {a.requestedName} · {timeAgo(a.createdAt)}</p>
                      {a.kind === "accept_short" && <p className="mt-1 text-sm text-ink-2">Fee {pkr(a.memberFee ?? 0)} · {METHOD_LABEL[a.payload.method ?? "cash"]}{a.payload.ref && ` · ${a.payload.ref}`}</p>}
                      {a.memberStatus === "archived" ? <p className="mt-1 text-sm text-overdue">They have left the gym since. Reject this, or bring them back first.</p>
                        : boss && <p className="mt-1 text-sm text-ink-2">{requestEffect(a, today)}</p>}
                    </div>
                    {boss && (
                      <div className="flex gap-2">
                        <Button size="sm" variant="danger" disabled={!canWrite || busy !== null} onClick={() => setRejecting(a)}><X size={15} /> Reject</Button>
                        <Button size="sm" variant="dark" disabled={!canWrite || busy !== null || a.memberStatus === "archived"} onClick={() => decide(a, "approve")}><Check size={15} /> {busy === a.id ? "Saving…" : "Approve"}</Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {done.length > 0 && (
            <Panel>
              <PanelHead title="Recent answers" />
              <ul className="divide-y divide-line">
                {done.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
                    <div className="min-w-[220px] flex-1">
                      <p><span className="font-medium">{requestTitle(a)}</span> for <button className="underline" onClick={() => setDrawer(a.memberId)}>{a.memberName}</button></p>
                      <p className="text-xs text-ink-3">{a.reason} · asked by {a.requestedName}</p>
                      {a.decisionNote && <p className="text-xs text-ink-2">{a.decidedName}: {a.decisionNote}</p>}
                    </div>
                    <Pill tone={a.status === "approved" ? "ok" : "bad"}>{a.status === "approved" ? "Approved" : "Rejected"}</Pill>
                    <span className="text-xs text-ink-3">{a.decidedName} · {a.decidedAt && fmtDateTime(a.decidedAt)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      )}
      {rejecting && <RejectModal request={rejecting} onClose={() => setRejecting(null)} onReject={(note) => decide(rejecting, "reject", note)} />}
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
    </>
  );
}

function RejectModal({ request: a, onClose, onReject }: { request: Approval; onClose: () => void; onReject: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Reject this request" width={440}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onReject(note.trim()); onClose(); }}>
        <p className="text-sm text-ink-2">{requestTitle(a)} for {a.memberName}, asked by {a.requestedName}. Nothing changes for the member.</p>
        <Field label="Message back (optional)" hint={`${a.requestedName} sees this`}><input className={inputCls} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ask them to pay the full fee" /></Field>
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="danger" type="submit" disabled={busy}>Reject</Button></div>
      </form>
    </Modal>
  );
}
