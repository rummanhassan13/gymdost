"use client";
import { Check, X } from "lucide-react";
import { useState } from "react";
import { useRequests } from "@/components/requests";
import { Avatar, Button, Modal, StatusBadge } from "@/components/ui";
import { fmtDateTime, num, pkr, timeAgo } from "@/lib/format";
import { requestEffect, requestTitle } from "@/lib/members";
import { type Approval, METHOD_LABEL } from "@/lib/types";
import { AppHeader, Group, Nothing, Row, Waiting } from "../kit";

type Screen = ReturnType<typeof useRequests>;
const ANSWERS = 10;

/** Fee and way of paying, for a payment that is less than the fee. */
const paid = (a: Approval) => a.kind === "accept_short" && `Fee ${pkr(a.memberFee ?? 0)} · ${METHOD_LABEL[a.payload.method ?? "cash"]}${a.payload.ref ? ` · ${a.payload.ref}` : ""}`;

function Ask({ a, today, boss, canWrite, busy, reject, openMember, onApprove }: { a: Approval; onApprove: () => void } & Pick<Screen, "today" | "boss" | "canWrite" | "busy" | "reject" | "openMember">) {
  const gone = a.memberStatus === "archived", facts = paid(a);
  return (
    <li className="overflow-hidden rounded-[18px] bg-paper" aria-label={`${requestTitle(a)}, ${a.memberName}`}>
      <h3 className="px-4 pt-4 text-[21px] font-extrabold leading-tight tracking-[-0.02em]">{requestTitle(a)}</h3>
      <Row onClick={() => openMember(a.memberId)} lead={<Avatar name={a.memberName} size={40} />} title={a.memberName} sub={a.memberStatus && <StatusBadge status={a.memberStatus} />} />
      <div className="space-y-2.5 px-4 pb-4 pt-1 text-[15px] leading-snug">
        <div>
          <p className="text-[16px] [overflow-wrap:anywhere]">“{a.reason}”</p>
          <p className="mt-1 text-[14px] text-ink-3">Asked by {a.requestedName} · {timeAgo(a.createdAt)}</p>
        </div>
        {facts && <p className="text-ink-2 [overflow-wrap:anywhere]">{facts}</p>}
        {gone ? <p className="text-overdue">They have left the gym since. Reject this, or bring them back first.</p>
          : boss && <p className="text-ink-2"><span className="block text-[14px] text-ink-3">If you approve</span>{requestEffect(a, today)}</p>}
      </div>
      {boss && (
        <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          <Button variant="danger" disabled={!canWrite || busy !== null} onClick={() => reject(a)}><X size={18} aria-hidden /> Reject</Button>
          <Button variant="dark" disabled={!canWrite || busy !== null || gone} onClick={onApprove}><Check size={18} aria-hidden /> {busy === a.id ? "Saving…" : "Approve"}</Button>
        </div>
      )}
    </li>
  );
}

/** Asks once more with what will happen: the list can move under a thumb, and most of these can't be undone in a tap. */
function ApproveSheet({ a, today, onClose, onApprove }: { a: Approval; today: string; onClose: () => void; onApprove: () => Promise<boolean> }) {
  const [busy, setBusy] = useState(false), facts = paid(a);
  return (
    <Modal open onClose={onClose} title={`${requestTitle(a)}?`} width={440}>
      <div className="space-y-2 text-[16px] leading-snug">
        <p className="font-medium">{a.memberName}</p>
        {facts && <p className="text-ink-2 [overflow-wrap:anywhere]">{facts}</p>}
        <p className="text-ink-2">{requestEffect(a, today)}</p>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button type="button" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="dark" disabled={busy} onClick={async () => { setBusy(true); await onApprove(); onClose(); }}>{busy ? "Saving…" : "Yes, approve"}</Button>
      </div>
    </Modal>
  );
}

function Answered({ a, onOpen }: { a: Approval; onOpen: () => void }) {
  const yes = a.status === "approved", Icon = yes ? Check : X;
  return (
    <button type="button" onClick={onOpen} className="block w-full px-4 py-3 text-left transition-colors active:bg-chalk">
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0 text-[16px] font-medium leading-snug">{requestTitle(a)}</span>
        <span className={`flex shrink-0 items-center gap-1 pt-0.5 text-[14px] font-medium ${yes ? "text-paid" : "text-overdue"}`}><Icon size={15} aria-hidden />{yes ? "Approved" : "Rejected"}</span>
      </span>
      <span className="mt-0.5 block truncate text-[15px] leading-snug text-ink-2">{a.memberName}</span>
      <span className="mt-1 block text-[14px] leading-snug text-ink-3 [overflow-wrap:anywhere]">{a.reason} · asked by {a.requestedName}</span>
      {a.decisionNote && <span className="mt-0.5 block text-[14px] leading-snug text-ink-2 [overflow-wrap:anywhere]">{a.decidedName}: {a.decisionNote}</span>}
      <span className="mt-0.5 block text-[13px] leading-snug text-ink-3">{a.decidedName}{a.decidedAt && ` · ${fmtDateTime(a.decidedAt)}`}</span>
    </button>
  );
}

/** What the desk needs a yes for, one card each, and what was answered before. */
export function RequestsPhone() {
  const s = useRequests(), { today, receptionist, data, error, reload, open, done, decide, openMember, sub, windows } = s;
  const [approving, setApproving] = useState<Approval | null>(null);
  const [all, setAll] = useState(false);
  return (
    <>
      <AppHeader title="Requests" sub={sub} />
      {!data ? (error ? <Nothing title="Requests couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : <Waiting rows={4} />) : (
        <>
          {open.length === 0 ? <div className="mb-7"><Nothing title="Nothing is waiting" body={receptionist ? "To ask for something, open a member and choose Freeze, Extend or Let in." : "New requests from the desk show up here and in the menu."} /></div> : (
            <section className="mb-7">
              <h2 className="mb-2.5 px-1 text-[20px] font-bold leading-tight">{receptionist ? "Waiting for an answer" : "Waiting for you"} <span className="num text-ink-3">{num(open.length)}</span></h2>
              <ul className="space-y-3">{open.map((a) => <Ask key={a.id} a={a} {...s} onApprove={() => setApproving(a)} />)}</ul>
            </section>
          )}
          {done.length > 0 && (
            <Group title="Recent answers">
              {(all ? done : done.slice(0, ANSWERS)).map((a) => <Answered key={a.id} a={a} onOpen={() => openMember(a.memberId)} />)}
              {!all && done.length > ANSWERS && <button type="button" onClick={() => setAll(true)} className="h-[52px] w-full text-[15px] font-medium active:bg-chalk">Show all {num(done.length)}</button>}
            </Group>
          )}
        </>
      )}
      {approving && <ApproveSheet a={approving} today={today} onClose={() => setApproving(null)} onApprove={() => decide(approving, "approve")} />}
      {windows}
    </>
  );
}
