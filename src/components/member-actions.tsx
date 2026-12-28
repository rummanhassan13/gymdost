"use client";
import { useId, useState } from "react";
import { act, api, ApiError } from "@/lib/api";
import { addDays } from "@/lib/dates";
import { digitsOnly, fmtDate, fmtLongDate, pkr } from "@/lib/format";
import { nDays } from "@/lib/members";
import { toast } from "@/lib/toast";
import type { Member } from "@/lib/types";
import { SheetFoot } from "./phone/sheet";
import { useCan, useToday } from "./session";
import { Button, Field, inputCls, Modal } from "./ui";

export type ActionKind = "freeze" | "extend" | "override" | "archive";
const TITLE: Record<ActionKind, string> = { freeze: "Freeze membership", extend: "Extend membership", override: "Let in for 24 hours", archive: "Mark as left" };
const HINT: Record<ActionKind, string> = { freeze: "e.g. Travelling for work", extend: "e.g. Gym closed for Eid", override: "e.g. Will pay tomorrow", archive: "e.g. Moved to another city" };
const MAX: Partial<Record<ActionKind, number>> = { freeze: 180, extend: 90 };

/** Freeze, extend, let in or mark as left. For someone at the desk the same form asks the owner or manager instead. Mount it only while it's open. */
export function MemberActionModal({ member: m, kind, onClose }: { member: Member; kind: ActionKind; onClose: () => void }) {
  const today = useToday(), id = useId();
  const boss = useCan("override");
  const [asking, setAsking] = useState(!boss);
  const [days, setDays] = useState(kind === "freeze" || kind === "extend" ? 7 : 0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const hasDays = kind === "freeze" || kind === "extend";
  const needsReason = asking || kind === "extend";
  const ok = (!hasDays || (days >= 1 && days <= MAX[kind]!)) && (!needsReason || reason.trim().length >= 3);

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const done = await act(async () => {
      if (asking) {
        await api.post("/api/approvals", { memberId: m.id, kind, payload: hasDays ? { days } : {}, reason: reason.trim() });
        return { title: "Request sent", body: "The owner or manager will see it under Requests." };
      }
      try {
        await api.post(`/api/members/${m.id}/action`, { action: kind, ...(hasDays ? { days } : {}), reason: reason.trim() });
      } catch (e) {
        // Their role changed while this was open: offer to ask instead.
        if (e instanceof ApiError && e.code === "needs_approval") { setAsking(true); return null; }
        throw e;
      }
      return kind === "freeze" ? { title: `${m.name} frozen for ${nDays(days)}`, body: "The fee moved by the same number of days." }
        : kind === "extend" ? { title: `${m.name} extended by ${nDays(days)}` }
        : kind === "override" ? { title: `${m.name} can enter for 24 hours`, body: "Saved in the record with your name." }
        : { title: `${m.name} marked as left`, body: "You can find them under Left and bring them back." };
    });
    setBusy(false);
    if (done) { toast({ tone: "ok", ...done }); onClose(); }
  };

  return (
    <Modal open onClose={onClose} title={asking ? `Ask: ${TITLE[kind].toLowerCase()}` : TITLE[kind]} width={440}>
      <form id={id} className="space-y-4 app:space-y-5 app:[&_p]:text-[15px] app:[&_p]:leading-snug app:[&_p]:rounded-[14px]" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {asking && <p className="rounded-[10px] bg-marigold-soft px-3 py-2 text-sm text-due">Only the owner or manager can do this. Send a request and they can approve it from their own phone.</p>}
        {kind === "freeze" && <p className="text-sm text-ink-2">The door pauses from today and the fee moves by the same number of days.</p>}
        {kind === "override" && <p className="text-sm text-ink-2">The door opens for {m.name} for 24 hours. The fee stays due on {fmtDate(m.dueDate)}.</p>}
        {kind === "archive" && (
          <p className="text-sm text-ink-2">
            {m.name} leaves the member list, the door closes and reminders stop. Payments and history are kept, and you can bring them back at any time.
            {m.credit > 0 && <span className="mt-2 block text-overdue">They have {pkr(m.credit)} in part payments that isn&apos;t used yet.</span>}
          </p>
        )}
        {hasDays && (
          <>
            <div className="flex flex-wrap gap-2 app:[&>*]:flex-1 app:[&>*]:px-2">
              {(kind === "freeze" ? [7, 14, 30] : [3, 7, 15]).map((d) => <Button key={d} type="button" variant={days === d ? "dark" : "outline"} onClick={() => setDays(d)}>{d} days</Button>)}
            </div>
            <Field label="Days" hint={`1 to ${MAX[kind]}`}><input className={inputCls} inputMode="numeric" enterKeyHint="done" value={days || ""} onChange={(e) => setDays(Number(digitsOnly(e.target.value).slice(0, 3)))} /></Field>
            {days >= 1 && days <= MAX[kind]! && (
              <p className="rounded-[10px] bg-chalk px-3 py-2 text-sm text-ink-2">
                {kind === "freeze" && <>Frozen until {fmtDate(addDays(today, days - 1))}. </>}
                Fee moves from {fmtDate(m.dueDate)} to {fmtLongDate(addDays(m.dueDate, days))}.
              </p>
            )}
          </>
        )}
        <Field label={needsReason ? "Reason" : "Reason (optional)"} hint={asking ? "The owner or manager reads this before deciding" : "Saved in the record of who did what"}>
          <input className={inputCls} enterKeyHint="done" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={HINT[kind]} />
        </Field>
        <SheetFoot className="flex justify-end gap-2">
          <Button type="button" className="app:hidden" onClick={onClose}>Cancel</Button>
          <Button variant={kind === "archive" && !asking ? "danger" : "dark"} type="submit" form={id} className="app:flex-1" disabled={!ok || busy}>
            {busy ? "Saving…" : asking ? "Ask the owner or manager" : kind === "freeze" ? `Freeze for ${nDays(days)}` : kind === "extend" ? `Add ${nDays(days)}` : kind === "override" ? "Open the door" : "Mark as left"}
          </Button>
        </SheetFoot>
      </form>
    </Modal>
  );
}
