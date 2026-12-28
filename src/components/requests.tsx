"use client";
import { useState } from "react";
import { act, api, useApi } from "@/lib/api";
import { requestTitle } from "@/lib/members";
import type { Approval } from "@/lib/types";
import { MemberDrawer } from "./gym";
import { useCan, useCanWrite, useToday } from "./session";
import { Button, Field, inputCls, Modal } from "./ui";

/* What the desk asked for and what was answered, for the wide screen and the phone app. */

export function useRequests() {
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

  return {
    today, boss, receptionist, canWrite, data, error, reload, busy, open, done, decide, reject: (a: Approval) => setRejecting(a), openMember: (id: string) => setDrawer(id),
    sub: receptionist ? "What you asked the owner or manager for, and what they said." : "When the desk needs a yes to freeze, extend, let someone in or take less than the fee, it lands here.",
    windows: (
      <>
        {rejecting && <RejectModal request={rejecting} onClose={() => setRejecting(null)} onReject={(note) => decide(rejecting, "reject", note)} />}
        <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
      </>
    ),
  };
}

function RejectModal({ request: a, onClose, onReject }: { request: Approval; onClose: () => void; onReject: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open onClose={onClose} title="Reject this request" width={440}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); setBusy(true); await onReject(note.trim()); onClose(); }}>
        <p className="text-sm text-ink-2">{requestTitle(a)} for {a.memberName}, asked by {a.requestedName}. Nothing changes for the member.</p>
        <Field label="Message back (optional)" hint={`${a.requestedName} sees this`}><input className={inputCls} value={note} maxLength={300} autoComplete="off" enterKeyHint="send" onChange={(e) => setNote(e.target.value)} placeholder="e.g. Ask them to pay the full fee" /></Field>
        <div className="flex justify-end gap-2 app:gap-3 app:[&>*]:flex-1"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="danger" type="submit" disabled={busy}>Reject</Button></div>
      </form>
    </Modal>
  );
}
