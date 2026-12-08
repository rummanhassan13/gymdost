"use client";

import { AlertTriangle, Check, CheckCircle2, Plus, ScanText, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Bubble, Receipt, useMessageText } from "@/components/gym";
import { Avatar, Button, Empty, Field, inputCls, Modal, PageHead, Panel, Pill, StatusBadge, Tabs, cx } from "@/components/ui";
import { addMonths, displayPhone, fmtDate, fmtDateTime, pkr, timeAgo, uid } from "@/lib/format";
import { memberStatus } from "@/lib/status";
import { useStore } from "@/lib/store";
import type { InboxFlag, InboxItem } from "@/lib/types";

const FLAG_TEXT: Record<InboxFlag, { title: string; body: string }> = {
  duplicate: { title: "Already used", body: "This transaction ID matches a payment that was confirmed before. Likely the same screenshot sent again." },
  amount_mismatch: { title: "Amount is short", body: "The amount is less than this member's plan fee." },
  unknown_number: { title: "Unknown number", body: "Sent from a number that isn't on any member's profile. Check who it's for." },
  old_date: { title: "Old receipt", body: "The payment date on the receipt is not recent." },
};

export default function InboxPage() {
  const inbox = useStore((s) => s.inbox);
  const members = useStore((s) => s.members);
  const plans = useStore((s) => s.plans);
  const settings = useStore((s) => s.settings);
  const { confirmInbox, rejectInbox } = useStore.getState();
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const list = useMemo(
    () => inbox.filter((i) => (tab === "pending" ? i.status === "pending" : i.status !== "pending")).sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)),
    [inbox, tab],
  );
  const [selId, setSelId] = useState<string | null>(null);
  const sel = list.find((i) => i.id === selId) ?? list[0];
  const [override, setOverride] = useState<Record<string, string>>({});
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const [q, setQ] = useState("");
  const text = useMessageText();

  const memberId = sel ? override[sel.id] ?? sel.memberId : undefined;
  const m = members.find((x) => x.id === memberId);
  const plan = m ? plans.find((p) => p.id === m.planId) : undefined;
  const hardStop = sel?.flags.includes("duplicate");

  const simulate = () => {
    const due = members.filter((x) => ["due_today", "due_soon", "overdue"].includes(memberStatus(x)) && !inbox.some((i) => i.memberId === x.id));
    const who = due[Math.floor(Math.random() * due.length)];
    if (!who) return;
    const price = plans.find((p) => p.id === who.planId)!.price;
    const kinds: InboxItem["receipt"]["kind"][] = ["Raast transfer", "Mobile wallet", "Bank transfer (IBFT)"];
    const kind = kinds[Math.floor(Math.random() * 3)];
    const now = new Date().toISOString();
    const item: InboxItem = {
      id: uid("i"),
      fromPhone: who.phone,
      fromName: who.name,
      receivedAt: now,
      memberId: who.id,
      matchReason: "Sent from the member's registered number. Amount matches their plan.",
      receipt: {
        kind,
        amount: price,
        paidOn: new Date(Date.now() - 90_000).toISOString(),
        txnId: `${kind === "Raast transfer" ? "RST" : kind === "Mobile wallet" ? "WLT" : "IBF"}${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
        senderName: who.name.toUpperCase(),
        toAccount: `${settings.gymName} · Raast ${settings.raastId}`,
      },
      confidence: 0.96,
      flags: [],
      status: "pending",
    };
    useStore.setState((s) => ({ inbox: [item, ...s.inbox] }));
    setTab("pending");
    setSelId(item.id);
    useStore.getState().toast({ title: `New screenshot from ${who.name}`, body: "Read and matched automatically.", tone: "info" });
  };

  const matches = q.length < 2 ? [] : members.filter((x) => x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  const confPct = sel ? Math.round(sel.confidence * 100) : 0;

  return (
    <>
      <PageHead
        title="Payment inbox"
        sub="Members reply to reminders with a payment screenshot. GymDost reads the amount, date and transaction ID, finds the member, and checks for repeats. You confirm with one tap."
        action={
          <Button onClick={simulate}>
            <Plus size={16} /> Simulate a new screenshot
          </Button>
        }
      />
      <div className="mb-4">
        <Tabs
          value={tab}
          onChange={(v) => {
            setTab(v);
            setSelId(null);
          }}
          items={[
            { value: "pending", label: `To check (${inbox.filter((i) => i.status === "pending").length})` },
            { value: "done", label: "Done" },
          ]}
        />
      </div>

      {list.length === 0 ? (
        <Panel>
          <Empty
            title={tab === "pending" ? "No screenshots waiting" : "Nothing confirmed yet"}
            body={tab === "pending" ? "When members reply to a reminder with a receipt, it shows up here already read and matched." : "Confirmed and rejected screenshots are kept here."}
            action={tab === "pending" && <Button onClick={simulate}>Simulate a new screenshot</Button>}
          />
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Panel className="overflow-hidden">
            <ul className="max-h-[70vh] divide-y divide-line overflow-auto">
              {list.map((i) => {
                const mm = members.find((x) => x.id === (override[i.id] ?? i.memberId));
                const active = sel?.id === i.id;
                return (
                  <li key={i.id}>
                    <button
                      onClick={() => setSelId(i.id)}
                      className={cx("flex w-full gap-3 px-4 py-3.5 text-left transition-colors", active ? "bg-chalk" : "hover:bg-chalk/60")}
                      aria-current={active}
                    >
                      <Avatar name={mm?.name ?? i.fromName} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-2">
                          <span className="truncate font-medium">{mm?.name ?? "Unmatched"}</span>
                          <span className="shrink-0 text-xs text-ink-3">{timeAgo(i.receivedAt)}</span>
                        </span>
                        <span className="mt-0.5 block text-sm text-ink-2">
                          {pkr(i.receipt.amount)} · {i.receipt.kind}
                        </span>
                        <span className="mt-1.5 flex flex-wrap gap-1">
                          {i.status === "confirmed" && <Pill tone="ok">Confirmed</Pill>}
                          {i.status === "rejected" && <Pill tone="bad">Rejected</Pill>}
                          {i.status === "pending" && i.flags.length === 0 && <Pill tone="ok">Looks right</Pill>}
                          {i.status === "pending" && i.flags.map((f) => <Pill key={f} tone={f === "duplicate" ? "bad" : "warn"}>{FLAG_TEXT[f].title}</Pill>)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {sel && (
            <Panel className="anim-rise overflow-hidden" key={sel.id}>
              <div className="grid gap-0 md:grid-cols-[minmax(0,300px)_1fr]">
                <div className="border-b border-line bg-[#efeae2] p-4 md:border-b-0 md:border-r">
                  <p className="mb-2 text-xs text-ink-3">
                    WhatsApp from {sel.fromName === "Unknown number" ? "an unknown number" : sel.fromName} · {displayPhone(sel.fromPhone)}
                  </p>
                  {m && <Bubble text={text(m, memberStatus(m) === "overdue" ? "overdue" : memberStatus(m) === "due_today" ? "today" : "before").slice(0, 110) + "…"} lang={m.lang} />}
                  <div className="mt-2 flex justify-start">
                    <div className="w-[88%] rounded-2xl rounded-bl-md bg-white p-1.5 shadow-[0_1px_0_rgba(0,0,0,.06)]">
                      <Receipt item={sel} compact />
                      <p className="px-1.5 pb-0.5 pt-1 text-right text-[11px] text-ink-3">{fmtDateTime(sel.receivedAt)}</p>
                    </div>
                  </div>
                </div>

                <div className="p-5">
                  <div className="flex items-center gap-2 text-sm text-ink-2">
                    <ScanText size={16} /> Read from the screenshot
                    <span className="ml-auto text-xs text-ink-3">{confPct}% sure of the match</span>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 rounded-[12px] border border-line p-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-ink-3">Amount</dt>
                      <dd className="font-semibold">{pkr(sel.receipt.amount)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-ink-3">Paid on</dt>
                      <dd>{fmtDateTime(sel.receipt.paidOn)}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-ink-3">Transaction ID</dt>
                      <dd className="font-medium">{sel.receipt.txnId}</dd>
                    </div>
                    <div className="col-span-2 sm:col-span-4">
                      <dt className="text-xs text-ink-3">Paid to</dt>
                      <dd>{sel.receipt.toAccount}</dd>
                    </div>
                  </dl>

                  {sel.flags.length > 0 && sel.status === "pending" && (
                    <div className="mt-3 space-y-2">
                      {sel.flags.map((f) => (
                        <div key={f} className={cx("flex gap-3 rounded-[12px] p-3 text-sm", f === "duplicate" ? "bg-overdue-soft text-overdue" : "bg-due-soft text-due")}>
                          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                          <div>
                            <p className="font-semibold">{FLAG_TEXT[f].title}</p>
                            <p>{FLAG_TEXT[f].body}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-5">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-medium">Matched member</p>
                      {sel.status === "pending" && (
                        <button className="text-xs text-ink-3 underline" onClick={() => setPickOpen(true)}>
                          Pick someone else
                        </button>
                      )}
                    </div>
                    {m && plan ? (
                      <div className="mt-2 flex items-center gap-3 rounded-[12px] bg-chalk p-3">
                        <Avatar name={m.name} />
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{m.name}</p>
                          <p className="text-xs text-ink-3">
                            {plan.name} · {pkr(plan.price)} · due {fmtDate(m.renewalDate)}
                          </p>
                        </div>
                        <StatusBadge status={memberStatus(m)} />
                      </div>
                    ) : (
                      <p className="mt-2 rounded-[12px] bg-chalk p-3 text-sm text-ink-3">No member matched. Pick one to confirm.</p>
                    )}
                    {sel.matchReason && sel.status === "pending" && !override[sel.id] && <p className="mt-2 text-xs text-ink-3">Why: {sel.matchReason}</p>}
                  </div>

                  {sel.status === "pending" ? (
                    <>
                      {m && plan && !hardStop && (
                        <p className="mt-5 rounded-[10px] bg-paid-soft px-3 py-2.5 text-sm text-paid">
                          Confirming renews {m.name.split(" ")[0]} until {fmtDate(addMonths(m.renewalDate, plan.months), { day: "numeric", month: "long" })}, turns door access on, and sends a WhatsApp receipt in{" "}
                          {m.lang === "ur" ? "Urdu" : m.lang === "roman" ? "Roman Urdu" : "English"}.
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap justify-end gap-2">
                        <Button variant="danger" onClick={() => setRejecting(true)}>
                          <X size={16} /> Reject
                        </Button>
                        <Button
                          variant="dark"
                          size="lg"
                          disabled={!m || hardStop}
                          title={hardStop ? "This transaction was already recorded" : undefined}
                          onClick={() => {
                            confirmInbox(sel.id, memberId!);
                            setSelId(null);
                          }}
                        >
                          <Check size={18} /> Confirm {pkr(sel.receipt.amount)}
                        </Button>
                      </div>
                      {hardStop && <p className="mt-2 text-right text-xs text-overdue">Confirm is blocked: this transaction ID was already used.</p>}
                    </>
                  ) : (
                    <p className={cx("mt-5 flex items-center gap-2 text-sm", sel.status === "confirmed" ? "text-paid" : "text-overdue")}>
                      {sel.status === "confirmed" ? <CheckCircle2 size={16} /> : <X size={16} />}
                      {sel.status === "confirmed" ? "Confirmed" : `Rejected: ${sel.rejectReason}`} by {sel.resolvedBy}
                    </p>
                  )}
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}

      <Modal open={rejecting} onClose={() => setRejecting(false)} title="Reject this screenshot" width={440}>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {["Duplicate screenshot", "Amount doesn't match", "Not a payment to this gym", "Can't read the receipt"].map((r) => (
              <Button key={r} size="sm" variant={reason === r ? "dark" : "outline"} onClick={() => setReason(r)}>
                {r}
              </Button>
            ))}
          </div>
          <Field label="Reason">
            <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setRejecting(false)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={!reason}
              onClick={() => {
                rejectInbox(sel!.id, reason);
                setRejecting(false);
                setReason("");
                setSelId(null);
              }}
            >
              Reject screenshot
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={pickOpen} onClose={() => setPickOpen(false)} title="Match to a member" width={460}>
        <Field label="Search members">
          <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type a name" />
        </Field>
        <ul className="mt-3 divide-y divide-line">
          {matches.map((x) => (
            <li key={x.id}>
              <button
                className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-chalk"
                onClick={() => {
                  setOverride((o) => ({ ...o, [sel!.id]: x.id }));
                  setPickOpen(false);
                  setQ("");
                }}
              >
                <Avatar name={x.name} size={30} />
                <span className="flex-1 text-sm">{x.name}</span>
                <StatusBadge status={memberStatus(x)} />
              </button>
            </li>
          ))}
        </ul>
      </Modal>
    </>
  );
}
