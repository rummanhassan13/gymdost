"use client";

import { Ban, CalendarPlus, DoorOpen, Fingerprint, MessageCircle, Snowflake, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { addMonths, displayPhone, fmtDate, fmtDateTime, parseDate, pkr, relDay, timeAgo } from "@/demo/format";
import { memberStatus, shouldHaveAccess } from "@/demo/status";
import { useStore } from "@/demo/store";
import { useShallow } from "zustand/react/shallow";
import { fill, LANG_LABEL, PAID_TEMPLATE_PKR, TEMPLATE_BILLING, TEMPLATE_LABEL } from "@/demo/templates";
import type { InboxItem, Member, PayMethod, TemplateKey } from "@/demo/types";
import { Avatar, Button, Drawer, Field, inputCls, Modal, Pill, StatusBadge, cx } from "@/components/ui";

export const METHOD_LABEL: Record<PayMethod, string> = {
  cash: "Cash",
  raast: "Raast",
  wallet: "Mobile wallet",
  bank: "Bank transfer",
  card: "Card",
};

export function usePlan(m?: Member) {
  return useStore((s) => (m ? s.plans.find((p) => p.id === m.planId) : undefined));
}

/** Builds the message text for a member using their language. */
export function useMessageText() {
  const templates = useStore((s) => s.templates);
  const settings = useStore((s) => s.settings);
  const plans = useStore((s) => s.plans);
  return (m: Member, key: TemplateKey, lang = m.lang, amountOverride?: number) => {
    const plan = plans.find((p) => p.id === m.planId)!;
    return fill(templates[key][lang], {
      name: m.name.split(" ")[0],
      gym: settings.gymName,
      date: fmtDate(m.renewalDate, { day: "numeric", month: "short" }),
      amount: (amountOverride ?? plan.price).toLocaleString("en-PK"),
      raast: settings.raastId,
      grace: settings.graceDays,
      until: fmtDate(addMonths(m.renewalDate, plan.months), { day: "numeric", month: "short" }),
    });
  };
}

export function suggestedTemplate(m: Member): TemplateKey {
  const s = memberStatus(m);
  if (s === "overdue" || s === "lapsed") return "overdue";
  if (s === "due_today") return "today";
  return "before";
}

/* ---------- WhatsApp-style bubble ---------- */
export function Bubble({ text, lang, side = "out", time }: { text: string; lang?: string; side?: "out" | "in"; time?: string }) {
  return (
    <div className={cx("flex", side === "out" ? "justify-end" : "justify-start")}>
      <div
        className={cx(
          "max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-[14px] leading-relaxed shadow-[0_1px_0_rgba(0,0,0,.06)]",
          side === "out" ? "rounded-br-md bg-[#dcf3e4] text-[#12321f]" : "rounded-bl-md bg-white text-ink",
          lang === "ur" && "urdu text-right text-[15px]",
        )}
      >
        {text}
        {time && <span className="mt-1 block text-right text-[11px] text-ink-3" dir="ltr">{time}</span>}
      </div>
    </div>
  );
}

/* ---------- Sample receipt (rendered, clearly marked) ---------- */
export function Receipt({ item, compact = false }: { item: InboxItem; compact?: boolean }) {
  const r = item.receipt;
  return (
    <div className={cx("receipt-paper relative overflow-hidden rounded-xl border border-line text-ink", compact ? "p-3 text-[12px]" : "p-4 text-[13px]")}>
      <span className="pointer-events-none absolute -right-8 top-4 rotate-[30deg] bg-iron/80 px-10 py-0.5 text-[10px] font-semibold tracking-wide text-white">SAMPLE</span>
      <p className="text-[11px] text-ink-3">Screenshot sent on WhatsApp</p>
      <p className="mt-1 font-semibold">{r.kind}</p>
      <p className="mt-2 font-display text-[26px] font-semibold leading-none" style={{ fontFamily: "var(--font-display)" }}>
        Rs. {r.amount.toLocaleString("en-PK")}
      </p>
      <p className="mt-1 text-paid">Transfer successful</p>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-ink-3">From</dt>
        <dd className="truncate">{r.senderName}</dd>
        <dt className="text-ink-3">To</dt>
        <dd className="truncate">{r.toAccount}</dd>
        <dt className="text-ink-3">Date</dt>
        <dd>{fmtDateTime(r.paidOn)}</dd>
        <dt className="text-ink-3">Txn ID</dt>
        <dd className="font-medium">{r.txnId}</dd>
      </dl>
    </div>
  );
}

/* ---------- Record payment ---------- */
export function RecordPaymentModal({ open, onClose, memberId }: { open: boolean; onClose: () => void; memberId?: string }) {
  const members = useStore((s) => s.members);
  const plans = useStore((s) => s.plans);
  const record = useStore((s) => s.recordPayment);
  const [selected, setSelected] = useState(memberId ?? "");
  const [query, setQuery] = useState("");
  const m = members.find((x) => x.id === (memberId ?? selected));
  const plan = m ? plans.find((p) => p.id === m.planId)! : undefined;
  const [amount, setAmount] = useState<string>("");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [ref, setRef] = useState("");
  const amt = Number(amount || plan?.price || 0);
  const cycles = plan ? Math.max(1, Math.round(amt / plan.price)) : 1;
  const until = m && plan ? addMonths(memberStatus(m) === "lapsed" ? new Date().toISOString().slice(0, 10) : m.renewalDate, plan.months * cycles) : "";
  const matches = useMemo(
    () => (query.length < 2 ? [] : members.filter((x) => x.name.toLowerCase().includes(query.toLowerCase()) || x.phone.includes(query.replace(/^0/, "")) || x.code === query).slice(0, 6)),
    [query, members],
  );

  const close = () => {
    setAmount("");
    setRef("");
    setQuery("");
    if (!memberId) setSelected("");
    onClose();
  };

  return (
    <Modal open={open} onClose={close} title="Record a payment">
      {!memberId && !m && (
        <Field label="Member" hint="Search by name, phone or device ID">
          <input className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. Ali or 0300…" />
          {matches.length > 0 && (
            <div className="mt-2 divide-y divide-line rounded-[10px] border border-line">
              {matches.map((x) => (
                <button key={x.id} onClick={() => setSelected(x.id)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-chalk">
                  <Avatar name={x.name} size={28} />
                  <span className="flex-1 text-sm">{x.name}</span>
                  <StatusBadge status={memberStatus(x)} />
                </button>
              ))}
            </div>
          )}
        </Field>
      )}
      {m && plan && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-[12px] bg-chalk p-3">
            <Avatar name={m.name} />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{m.name}</p>
              <p className="text-xs text-ink-3">
                {plan.name} · {pkr(plan.price)} · due {fmtDate(m.renewalDate)}
              </p>
            </div>
            {!memberId && (
              <button className="text-xs text-ink-3 underline" onClick={() => setSelected("")}>
                Change
              </button>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Amount (PKR)">
              <input className={inputCls} inputMode="numeric" value={amount} placeholder={String(plan.price)} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Field label="Paid by">
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                {Object.entries(METHOD_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {method !== "cash" && (
            <Field label="Transaction ID" hint="Stops the same transfer being recorded twice">
              <input className={inputCls} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="From the receipt" />
            </Field>
          )}
          <p className="rounded-[10px] bg-paid-soft px-3 py-2.5 text-sm text-paid">
            {amt < plan.price
              ? `This is less than the ${pkr(plan.price)} fee. The renewal will still be recorded for one cycle.`
              : `Renews ${cycles > 1 ? `${cycles} cycles ` : ""}until ${fmtDate(until, { day: "numeric", month: "long" })}. Door access turns on straight away.`}
          </p>
          <p className="text-xs text-ink-3">Payments can't be deleted. If this is a mistake, the owner can reverse it with a reason.</p>
          <div className="flex justify-end gap-2">
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="dark"
              disabled={amt <= 0}
              onClick={() => {
                record(m.id, amt, method, ref || undefined);
                close();
              }}
            >
              Record {pkr(amt)}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

/* ---------- Send reminder ---------- */
export function ReminderModal({ open, onClose, memberIds, initialTemplate }: { open: boolean; onClose: () => void; memberIds: string[]; initialTemplate?: TemplateKey }) {
  const members = useStore(useShallow((s) => s.members.filter((m) => memberIds.includes(m.id))));
  const mode = useStore((s) => s.settings.waMode);
  const send = useStore((s) => s.sendReminders);
  const logClick = useStore((s) => s.logClickToSend);
  const toast = useStore((s) => s.toast);
  const text = useMessageText();
  const first = members[0];
  const [template, setTemplate] = useState<TemplateKey>(initialTemplate ?? (first ? suggestedTemplate(first) : "before"));
  if (!first) return null;
  const optedIn = members.filter((m) => m.optIn).length;
  const cost = TEMPLATE_BILLING[template] === "paid" ? optedIn * PAID_TEMPLATE_PKR : 0;
  const single = members.length === 1;

  return (
    <Modal open={open} onClose={onClose} title={single ? `Remind ${first.name}` : `Remind ${members.length} members`} width={560}>
      <div className="space-y-4">
        <Field label="Message">
          <select className={inputCls} value={template} onChange={(e) => setTemplate(e.target.value as TemplateKey)}>
            {(["before", "today", "overdue"] as TemplateKey[]).map((k) => (
              <option key={k} value={k}>
                {TEMPLATE_LABEL[k]}
              </option>
            ))}
          </select>
        </Field>
        <div className="rounded-[14px] bg-[#efeae2] p-4">
          <p className="mb-2 text-xs text-ink-3">
            Preview for {first.name.split(" ")[0]} · {LANG_LABEL[first.lang]}
            {!single && " · each member gets it in their own language"}
          </p>
          <Bubble text={text(first, template)} lang={first.lang} />
        </div>

        {mode === "click" ? (
          <>
            <p className="text-sm text-ink-2">
              Click-to-send mode: WhatsApp opens on this device with the message ready. You choose the chat and press send, from the gym&apos;s own phone. No message fees.
            </p>
            <div className="flex justify-end gap-2">
              <Button onClick={onClose}>Cancel</Button>
              <Button
                variant="wa"
                onClick={() => {
                  // Demo numbers aren't real, so WhatsApp opens without a recipient: you pick the chat.
                  const url = `https://wa.me/?text=${encodeURIComponent(text(first, template))}`;
                  window.open(url, "_blank", "noopener");
                  logClick(first.id, template);
                  onClose();
                }}
              >
                <MessageCircle size={16} /> Open WhatsApp
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-line px-3 py-2.5 text-sm">
              <span>
                Sends from {mode === "own" ? "your gym's WhatsApp number" : "the GymDost shared number"} to {optedIn} {optedIn === 1 ? "member" : "members"}
                {members.length > optedIn && <span className="text-ink-3"> ({members.length - optedIn} not opted in, skipped)</span>}
              </span>
              <span className="text-ink-3">{cost ? `≈ ${pkr(cost)} Meta fee` : "Free"}</span>
            </div>
            <div className="flex justify-end gap-2">
              <Button onClick={onClose}>Cancel</Button>
              <Button
                variant="wa"
                disabled={optedIn === 0}
                onClick={() => {
                  const n = send(memberIds, template, mode);
                  toast({ title: `Reminder sent to ${n} ${n === 1 ? "member" : "members"}`, body: "Replies with receipt screenshots will land in the payment inbox.", tone: "ok" });
                  onClose();
                }}
              >
                <MessageCircle size={16} /> Send on WhatsApp
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------- Member drawer ---------- */
export function MemberDrawer({ memberId, onClose }: { memberId: string | null; onClose: () => void }) {
  const m = useStore((s) => s.members.find((x) => x.id === memberId));
  const plan = usePlan(m);
  const payments = useStore(useShallow((s) => s.payments.filter((p) => p.memberId === memberId).sort((a, b) => b.at.localeCompare(a.at))));
  const messages = useStore(useShallow((s) => s.messages.filter((p) => p.memberId === memberId).slice(0, 6)));
  const checkins = useStore(useShallow((s) => s.checkins.filter((c) => c.memberId === memberId).slice(-8).reverse()));
  const role = useStore((s) => s.role);
  const grace = useStore((s) => s.settings.graceDays);
  const override = useStore((s) => (memberId ? s.overrides[memberId] : undefined));
  const { freezeMember, unfreezeMember, extendMember, overrideAccess, reversePayment, updateMember } = useStore.getState();
  const [payOpen, setPayOpen] = useState(false);
  const [remOpen, setRemOpen] = useState(false);
  const [freezeOpen, setFreezeOpen] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [reverseId, setReverseId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(7);

  if (!m || !plan) return null;
  const status = memberStatus(m);
  const access = shouldHaveAccess(m, grace) || (override && new Date(override) > new Date());

  return (
    <Drawer
      open={!!memberId}
      onClose={onClose}
      title={
        <div className="flex items-center gap-3">
          <Avatar name={m.name} size={40} />
          <div className="min-w-0">
            <p className="truncate text-[17px] font-semibold">{m.name}</p>
            <p className="text-xs text-ink-3">
              Device ID {m.code} · {displayPhone(m.phone)}
            </p>
          </div>
        </div>
      }
    >
      <div className="space-y-4 p-5">
        <div className="rounded-[14px] border border-line bg-paper p-4">
          <div className="flex items-center justify-between">
            <StatusBadge status={status} />
            <span className={cx("inline-flex items-center gap-1.5 text-xs font-medium", access ? "text-paid" : "text-overdue")}>
              {access ? <DoorOpen size={14} /> : <Ban size={14} />}
              {access ? "Door access on" : "Door access paused"}
            </span>
          </div>
          <p className="mt-3 font-display text-[22px] font-semibold leading-tight" style={{ fontFamily: "var(--font-display)" }}>
            {status === "frozen" ? `Frozen until ${fmtDate(m.frozenUntil!)}` : `Renewal ${relDay(m.renewalDate)}`}
          </p>
          <p className="text-sm text-ink-2">
            {fmtDate(m.renewalDate, { weekday: "short", day: "numeric", month: "long" })} · {plan.name} · {pkr(plan.price)}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button size="sm" variant="dark" onClick={() => setPayOpen(true)}>
              <Wallet size={15} /> Record payment
            </Button>
            <Button size="sm" variant="wa" onClick={() => setRemOpen(true)}>
              <MessageCircle size={15} /> Remind
            </Button>
            {status === "frozen" ? (
              <Button size="sm" onClick={() => unfreezeMember(m.id)}>
                <Snowflake size={15} /> End freeze
              </Button>
            ) : (
              <Button size="sm" onClick={() => setFreezeOpen(true)}>
                <Snowflake size={15} /> Freeze
              </Button>
            )}
            <Button size="sm" onClick={() => setExtendOpen(true)}>
              <CalendarPlus size={15} /> Extend
            </Button>
            {!access && (
              <Button size="sm" onClick={() => overrideAccess(m.id)}>
                <DoorOpen size={15} /> Let in for 24 h
              </Button>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-3 rounded-[14px] border border-line bg-paper p-4 text-sm">
          <div>
            <dt className="text-xs text-ink-3">Member since</dt>
            <dd>{fmtDate(m.joinDate, { day: "numeric", month: "short", year: "numeric" })}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">Visits, last 30 days</dt>
            <dd>
              {m.visits30} {m.visits30 <= 3 && status !== "lapsed" && status !== "frozen" && <Pill tone="warn">Dropping off</Pill>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">Last visit</dt>
            <dd>{m.lastVisit ? timeAgo(m.lastVisit) : "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-ink-3">WhatsApp</dt>
            <dd className="flex items-center gap-2">
              <select
                className="rounded-md border border-line bg-paper px-1.5 py-0.5 text-sm"
                value={m.lang}
                onChange={(e) => updateMember(m.id, { lang: e.target.value as Member["lang"] })}
                aria-label="Message language"
              >
                {Object.entries(LANG_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              {!m.optIn && <Pill tone="bad">No opt-in</Pill>}
            </dd>
          </div>
          {m.notes && (
            <div className="col-span-2">
              <dt className="text-xs text-ink-3">Notes</dt>
              <dd>{m.notes}</dd>
            </div>
          )}
        </dl>

        <section className="rounded-[14px] border border-line bg-paper">
          <h3 className="border-b border-line px-4 py-3 text-[15px] font-semibold">Payments</h3>
          <ul className="divide-y divide-line">
            {payments.length === 0 && <li className="px-4 py-4 text-sm text-ink-3">No payments yet.</li>}
            {payments.map((p) => (
              <li key={p.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className={cx("font-medium", p.status === "reversed" && "text-ink-3 line-through")}>{pkr(p.amount)}</p>
                  <p className="text-xs text-ink-3">
                    {fmtDateTime(p.at)} · {METHOD_LABEL[p.method]} · {p.recordedBy}
                  </p>
                  {p.status === "reversed" && <p className="text-xs text-overdue">Reversed: {p.reverseReason}</p>}
                </div>
                {p.status === "confirmed" && role === "owner" && (
                  <button className="text-xs text-ink-3 underline hover:text-overdue" onClick={() => setReverseId(p.id)}>
                    Reverse
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-[14px] border border-line bg-paper">
          <h3 className="border-b border-line px-4 py-3 text-[15px] font-semibold">Recent activity</h3>
          <ul className="divide-y divide-line text-sm">
            {[
              ...messages.map((x) => ({ at: x.at, icon: <MessageCircle size={14} />, text: `${TEMPLATE_LABEL[x.template]} · ${x.status}` })),
              ...checkins.map((c) => ({
                at: c.at,
                icon: c.result === "allowed" ? <Fingerprint size={14} /> : <Ban size={14} className="text-overdue" />,
                text: c.result === "allowed" ? `Checked in by ${c.method === "qr" ? "QR" : "fingerprint"}` : `Turned away: ${c.reason}`,
              })),
            ]
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 10)
              .map((x, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="text-ink-3">{x.icon}</span>
                  <span className="flex-1">{x.text}</span>
                  <span className="text-xs text-ink-3">{fmtDateTime(x.at)}</span>
                </li>
              ))}
          </ul>
        </section>
      </div>

      <RecordPaymentModal open={payOpen} onClose={() => setPayOpen(false)} memberId={m.id} />
      {remOpen && <ReminderModal open onClose={() => setRemOpen(false)} memberIds={[m.id]} />}
      <Modal open={freezeOpen} onClose={() => setFreezeOpen(false)} title="Freeze membership" width={420}>
        <p className="mb-4 text-sm text-ink-2">Door access pauses and the renewal date moves back by the same number of days.</p>
        <div className="mb-5 flex gap-2">
          {[7, 14, 30].map((d) => (
            <Button key={d} variant={days === d ? "dark" : "outline"} onClick={() => setDays(d)}>
              {d} days
            </Button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button onClick={() => setFreezeOpen(false)}>Cancel</Button>
          <Button
            variant="dark"
            onClick={() => {
              freezeMember(m.id, days);
              setFreezeOpen(false);
            }}
          >
            Freeze for {days} days
          </Button>
        </div>
      </Modal>
      <Modal open={extendOpen} onClose={() => setExtendOpen(false)} title="Extend membership" width={420}>
        <div className="space-y-4">
          <Field label="Days to add">
            <input className={inputCls} inputMode="numeric" value={days} onChange={(e) => setDays(Number(e.target.value.replace(/\D/g, "")) || 0)} />
          </Field>
          <Field label="Reason" hint="Saved in the audit log">
            <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Gym closed for Eid" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setExtendOpen(false)}>Cancel</Button>
            <Button
              variant="dark"
              disabled={!reason || days <= 0}
              onClick={() => {
                extendMember(m.id, days, reason);
                setExtendOpen(false);
                setReason("");
              }}
            >
              Add {days} days
            </Button>
          </div>
        </div>
      </Modal>
      <Modal open={!!reverseId} onClose={() => setReverseId(null)} title="Reverse this payment" width={440}>
        <div className="space-y-4">
          <p className="text-sm text-ink-2">The payment stays in the ledger marked as reversed. The renewal date moves back if this was the latest payment.</p>
          <Field label="Reason">
            <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Entered twice by mistake" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setReverseId(null)}>Cancel</Button>
            <Button
              variant="danger"
              disabled={!reason}
              onClick={() => {
                reversePayment(reverseId!, reason);
                setReverseId(null);
                setReason("");
              }}
            >
              Reverse payment
            </Button>
          </div>
        </div>
      </Modal>
    </Drawer>
  );
}

export function useMemberMap() {
  const members = useStore((s) => s.members);
  return useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
}

export { parseDate };
