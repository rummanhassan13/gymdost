"use client";
import { Check, X } from "lucide-react";
import { RequestsPhone } from "@/components/phone/screens/Requests";
import { usePhone } from "@/components/phone/use-phone";
import { useRequests } from "@/components/requests";
import { Avatar, Button, Empty, PageHead, Panel, PanelHead, Pill, StatusBadge } from "@/components/ui";
import { fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { requestEffect, requestTitle } from "@/lib/members";
import { METHOD_LABEL } from "@/lib/types";

export default function ApprovalsPage() { return usePhone() ? <RequestsPhone /> : <RequestsWide />; }

function RequestsWide() {
  const { today, boss, receptionist, canWrite, data, error, reload, busy, open, done, decide, reject, openMember, sub, windows } = useRequests();

  return (
    <>
      <PageHead title="Requests" sub={sub} />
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
                        <button className="underline" onClick={() => openMember(a.memberId)}>{a.memberName}</button>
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
                        <Button size="sm" variant="danger" disabled={!canWrite || busy !== null} onClick={() => reject(a)}><X size={15} /> Reject</Button>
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
                      <p><span className="font-medium">{requestTitle(a)}</span> for <button className="underline" onClick={() => openMember(a.memberId)}>{a.memberName}</button></p>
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
      {windows}
    </>
  );
}
