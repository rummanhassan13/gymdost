"use client";

import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Info, Plus, ScanText, Undo2, UploadCloud, X, ZoomIn, ZoomOut } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { MemberPicker } from "@/components/gym";
import { InboxPhone } from "@/components/phone/screens/Inbox";
import { usePhone } from "@/components/phone/use-phone";
import { addReceipts, busyReading, endLine, readingLine, RejectModal, sureLine, usedLine, useInbox, useLeft, usePaste, useReceipt, VIA, who } from "@/components/receipts";
import { useCanDo } from "@/components/session";
import { Avatar, Button, Empty, Field, inputCls, Modal, PageHead, Panel, Pill, StatusBadge, Tabs, cx } from "@/components/ui";
import { digitsOnly, displayPhone, fmtDate, fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { FLAG_TEXT, INBOX_METHODS, looksClean, type InboxFlag, type InboxItem, type InboxMethod } from "@/lib/inbox";
import { toast } from "@/lib/toast";
import { METHOD_LABEL } from "@/lib/types";

/* ---------- the picture ---------- */
function Picture({ item }: { item: InboxItem }) {
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [broken, setBroken] = useState(false);
  const src = `/api/files/${item.fileId}`;
  if (!item.fileId || broken)
    return (
      <div className="rounded-xl border border-line bg-paper p-6 text-center text-sm text-ink-3">
        {item.fileId ? "The picture couldn't be loaded." : "There is no picture."}
        {item.fileId && <Button size="sm" className="mt-3" onClick={() => setBroken(false)}>Try again</Button>}
      </div>
    );
  return (
    <>
      <button className="group relative block w-full overflow-hidden rounded-xl border border-line bg-paper" onClick={() => { setZoom(1); setOpen(true); }} aria-label="Open the receipt picture">
        {/* eslint-disable-next-line @next/next/no-img-element -- private picture, must not pass through the image optimiser */}
        <img src={src} alt={`Receipt picture from ${who(item)}`} className="mx-auto max-h-[460px] w-full object-contain" onError={() => setBroken(true)} />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-iron/80 px-2.5 py-1 text-xs text-white"><ZoomIn size={14} /> Zoom</span>
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Receipt picture" width={920}>
        <div className="mb-3 flex items-center gap-2">
          <Button size="sm" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Zoom out"><ZoomOut size={16} /></Button>
          <Button size="sm" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label="Zoom in"><ZoomIn size={16} /></Button>
          <span className="text-xs text-ink-3">{Math.round(zoom * 100)}%</span>
        </div>
        <div className="max-h-[70vh] overflow-auto rounded-xl bg-chalk">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="Receipt picture, large" className="mx-auto max-w-none" style={{ width: `${zoom * 100}%` }} />
        </div>
      </Modal>
    </>
  );
}

function Warnings({ flags, usedFor }: { flags: InboxFlag[]; usedFor: string | null }) {
  if (!flags.length) return null;
  return (
    <ul className="mt-3 space-y-2" aria-label="Warnings">
      {flags.map((f) => (
        <li key={f} className={cx("flex gap-3 rounded-[12px] p-3 text-sm", FLAG_TEXT[f].tone === "warn" ? "bg-due-soft text-due" : "bg-overdue-soft text-overdue")}>
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">{FLAG_TEXT[f].title}</p>
            <p>{FLAG_TEXT[f].body}{usedLine(f, usedFor)}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- one screenshot ---------- */
function Detail({ item, onDone, onBack, reload }: { item: InboxItem; onDone: () => void; onBack: () => void; reload: () => Promise<unknown> }) {
  const [picking, setPicking] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const check = useReceipt(item, { reload, onDone: (said) => { toast({ tone: "ok", ...said }); onDone(); } });
  const { today, canDesk, canAccept, busy, m, n, amount, txnId, paid, method, flags, stop, pending, plan, short, missing, effect, accept, setAccept, why, setWhy, type, leave, pickMethod } = check;
  const end = endLine(item), sure = sureLine(item);

  return (
    <Panel className="anim-rise overflow-hidden">
      <button onClick={onBack} className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm font-medium lg:hidden"><ArrowLeft size={16} /> All screenshots</button>
      <div className="grid gap-0 md:grid-cols-[minmax(0,300px)_1fr]">
        <div className="border-b border-line bg-[#efeae2] p-4 md:border-b-0 md:border-r">
          <p className="mb-2 text-xs text-ink-3">{VIA[item.via]} · {item.via === "desk" ? item.fromName : [item.fromName, item.fromPhone && displayPhone(item.fromPhone)].filter(Boolean).join(" · ")} · {fmtDateTime(item.receivedAt)}</p>
          <Picture key={item.fileId} item={item} />
          {item.note && <p className="mt-2 text-sm text-ink-2">Note: {item.note}</p>}
        </div>

        <div className="min-w-0 p-5">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2" role="status">
            <ScanText size={16} />
            {readingLine(item)}
            {sure && <span className="ml-auto text-xs text-ink-3">{sure}</span>}
          </div>

          {pending && canDesk ? (
            <div className="mt-3 grid gap-3 rounded-[12px] border border-line p-4 sm:grid-cols-2">
              <Field label="Amount (PKR)">
                <input className={inputCls} inputMode="numeric" value={amount} onChange={(e) => type({ amount: digitsOnly(e.target.value).slice(0, 8) })}
                  onBlur={leave.amount} />
              </Field>
              <Field label="Paid by">
                <select className={inputCls} value={method} onChange={(e) => pickMethod(e.target.value as InboxMethod)}>
                  {!method && <option value="">Choose</option>}
                  {INBOX_METHODS.map((k) => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
                </select>
              </Field>
              <Field label="Transaction ID">
                <input className={inputCls} value={txnId} autoComplete="off" spellCheck={false} onChange={(e) => type({ txnId: e.target.value.slice(0, 60) })}
                  onBlur={leave.txnId} />
              </Field>
              <Field label="Paid on">
                <input className={inputCls} type="datetime-local" value={paid} max={`${today}T23:59`} onChange={(e) => type({ paid: e.target.value })}
                  onBlur={leave.paid} />
              </Field>
            </div>
          ) : (
            <dl className="mt-3 grid grid-cols-2 gap-3 rounded-[12px] border border-line p-4 text-sm">
              <div><dt className="text-xs text-ink-3">Amount</dt><dd className="font-semibold">{item.amount === null ? "Not read" : pkr(item.amount)}</dd></div>
              <div><dt className="text-xs text-ink-3">Paid by</dt><dd>{item.method ? METHOD_LABEL[item.method] : "Not read"}</dd></div>
              <div><dt className="text-xs text-ink-3">Transaction ID</dt><dd className="break-all font-medium">{item.txnId ?? "Not read"}</dd></div>
              <div><dt className="text-xs text-ink-3">Paid on</dt><dd>{item.paidOn ? fmtDateTime(item.paidOn) : "Not read"}</dd></div>
            </dl>
          )}
          {(item.senderName || item.toAccount) && (
            <dl className="mt-3 grid gap-x-4 gap-y-1 px-1 text-sm sm:grid-cols-2">
              {item.senderName && <div><dt className="inline text-ink-3">From: </dt><dd className="inline break-words">{item.senderName}</dd></div>}
              {item.toAccount && <div><dt className="inline text-ink-3">Paid to: </dt><dd className="inline break-words">{item.toAccount}</dd></div>}
            </dl>
          )}

          {pending && <Warnings flags={flags} usedFor={item.usedFor} />}

          <div className="mt-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Member</p>
              {pending && canDesk && <button className="py-1 text-xs text-ink-3 underline" onClick={() => setPicking(true)}>{m ? "Pick someone else" : "Search members"}</button>}
            </div>
            {m ? (
              <div className="mt-2 flex items-center gap-3 rounded-[12px] bg-chalk p-3">
                <Avatar name={m.name} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{m.name}</p>
                  <p className="text-xs text-ink-3">{m.planName} · {m.due ? `${pkr(m.due)} due ${fmtDate(m.dueDate)}` : `paid until ${fmtDate(m.dueDate)}`}</p>
                </div>
                <StatusBadge status={m.status} />
              </div>
            ) : item.suggestions.length && canDesk ? (
              <ul className="mt-2 divide-y divide-line rounded-[12px] bg-chalk" aria-label="It could be">
                {item.suggestions.map((s) => (
                  <li key={s.id} className="flex items-center gap-3 p-3">
                    <Avatar name={s.name} size={30} />
                    <span className="min-w-0 flex-1 text-sm"><span className="font-medium">{s.name}</span><span className="block text-xs text-ink-3">{s.reason} · {pkr(s.due)} due</span></span>
                    <Button size="sm" onClick={() => void check.pickMember(s.id)}>Choose</Button>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 rounded-[12px] bg-chalk p-3 text-sm text-ink-3">{busyReading(item) ? "We look for the member once the picture is read." : "Nobody matched. Search for the member to confirm."}</p>}
            {pending && m && item.matchReason && <p className="mt-2 text-xs text-ink-3">Why: {item.matchReason}</p>}
          </div>

          {pending ? (
            canDesk ? (
              <>
                {m && plan && !stop && (
                  <p className={cx("mt-5 rounded-[10px] px-3 py-2.5 text-sm", plan.cycles ? "bg-paid-soft text-paid" : "bg-due-soft text-due")}>
                    {effect}
                  </p>
                )}
                {short && canAccept && !stop && (
                  <div className="mt-3 rounded-[10px] border border-line p-3">
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4" checked={accept} onChange={(e) => setAccept(e.target.checked)} /> Accept {pkr(n)} as the full fee</label>
                    {accept && <input aria-label="Reason for accepting less" className={cx(inputCls, "mt-2")} value={why} maxLength={200} onChange={(e) => setWhy(e.target.value)} placeholder="Reason, for the record" />}
                  </div>
                )}
                <p className="mt-4 flex gap-2 text-sm text-ink-2"><Info size={18} className="mt-0.5 shrink-0" /> Check the money has arrived in your account before confirming: a screenshot can be faked.</p>
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button variant="danger" size="lg" disabled={busy} onClick={() => setRejecting(true)}><X size={16} /> Reject</Button>
                  <Button variant="dark" size="lg" disabled={busy || stop || !!missing} onClick={check.confirm}><Check size={18} /> {busy ? "Recording…" : n ? `Confirm ${pkr(n)}` : "Confirm"}</Button>
                </div>
                {(stop || missing) && <p className={cx("mt-2 text-right text-xs", stop ? "text-overdue" : "text-ink-3")}>{stop ? "You can't confirm this: the transaction ID was already used." : missing}</p>}
              </>
            ) : <p className="mt-5 text-sm text-ink-3">You can look at this but not confirm it.</p>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className={cx("flex items-center gap-2 text-sm", end.good ? "text-paid" : "text-overdue")}>
                {end.good ? <CheckCircle2 size={16} className="shrink-0" /> : <X size={16} className="shrink-0" />}
                <span>
                  {end.text}
                  {item.resolvedAt && <span className="block text-xs text-ink-3">{fmtDateTime(item.resolvedAt)}</span>}
                </span>
              </p>
              {check.canReopen && <Button disabled={busy} onClick={check.reopen}><Undo2 size={16} /> Put back in the inbox</Button>}
            </div>
          )}
        </div>
      </div>

      {rejecting && <RejectModal check={check} onClose={() => setRejecting(false)} />}
      <Modal open={picking} onClose={() => setPicking(false)} title="Who is this payment for?" width={480}>
        <MemberPicker autoFocus onPick={async (x) => { if (await check.pickMember(x.id)) setPicking(false); }} />
      </Modal>
    </Panel>
  );
}

/* ---------- the page ---------- */
export default function InboxPage() { return usePhone() ? <InboxPhone /> : <InboxWide />; }

function InboxWide() {
  const canAdd = useCanDo("inbox");
  const { tab, switchTab, list, data, error, reload, pending, more, showOlder } = useInbox();
  const [selId, setSelId] = useState<string | null>(null);
  const sel = list.find((i) => i.id === selId) ?? list[0];
  const picked = !!selId && sel?.id === selId; // on a narrow screen, the list and the details take turns
  const sending = useLeft();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const show = (v: "pending" | "done") => { switchTab(v); setSelId(null); };
  const add = async (files: File[]) => { const last = await addReceipts(files); if (last) { show("pending"); setSelId(last); } };
  usePaste(canAdd, (f) => void add(f));

  const addButton = canAdd && <Button variant="dark" disabled={sending > 0} onClick={() => input.current?.click()}><Plus size={16} /> {sending ? `Adding ${sending}…` : "Add a screenshot"}</Button>;
  return (
    <div
      className="relative"
      onDragOver={(e) => { if (canAdd && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { if (!canAdd) return; e.preventDefault(); setOver(false); void add([...e.dataTransfer.files]); }}
      data-testid="inbox"
    >
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-label="Add a screenshot" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; void add(f); }} />
      {over && <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-[var(--radius-card)] border-2 border-dashed border-marigold bg-marigold-soft/90"><p className="flex items-center gap-2 font-semibold"><UploadCloud /> Drop the screenshot here</p></div>}
      <PageHead title="Payment inbox" sub="Receipts members upload from their payment link, read and matched for you. Got one on WhatsApp? Add it here: choose it, drop it or paste it." action={addButton} />
      <div className={cx("mb-4", picked && "hidden lg:block")}>
        <Tabs value={tab} onChange={show} items={[{ value: "pending", label: `To check (${pending})` }, { value: "done", label: "Done" }]} />
      </div>

      {!data ? (
        <Panel>{error ? <Empty title="The inbox couldn't be loaded" body={error.message} action={<Button onClick={() => void reload()}>Try again</Button>} /> : <p className="px-6 py-12 text-center text-sm text-ink-3" role="status">Loading…</p>}</Panel>
      ) : list.length === 0 ? (
        <Panel>
          <Empty title={tab === "pending" ? "No screenshots waiting" : "Nothing here yet"}
            body={tab === "pending" ? "Each fee reminder has a link where the member uploads their receipt. It shows up here, read and matched." : "Confirmed and rejected screenshots are kept here."}
            action={tab === "pending" && <><Link href="/app/renewals" className="inline-flex h-10 items-center rounded-[10px] border border-line-strong px-4 text-sm font-medium hover:bg-chalk">See who to remind</Link></>} />
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <Panel className={cx("self-start overflow-hidden", picked && "hidden lg:block")}>
            <ul className="divide-y divide-line overflow-auto lg:max-h-[74vh]" aria-label="Screenshots">
              {list.map((i) => (
                <li key={i.id}>
                  <button onClick={() => setSelId(i.id)} className={cx("flex w-full gap-3 px-4 py-3.5 text-left transition-colors", sel?.id === i.id ? "lg:bg-chalk" : "hover:bg-chalk/60")} aria-current={sel?.id === i.id}>
                    <Avatar name={who(i)} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2"><span className="truncate font-medium">{who(i)}</span><span className="shrink-0 text-xs text-ink-3">{timeAgo(i.receivedAt)}</span></span>
                      <span className="mt-0.5 block text-sm text-ink-2">{i.amount !== null ? pkr(i.amount) : busyReading(i) ? "Reading…" : "Amount not read"}{i.method && ` · ${METHOD_LABEL[i.method]}`}</span>
                      <span className="mt-1.5 flex flex-wrap gap-1">
                        {i.status === "confirmed" && (i.payment?.reversed ? <Pill tone="bad">Reversed</Pill> : <Pill tone="ok">Confirmed</Pill>)}
                        {i.status === "rejected" && <Pill tone="bad">Rejected</Pill>}
                        {looksClean(i) && <Pill tone="ok">Matched</Pill>}
                        {i.status === "pending" && i.flags.map((f) => <Pill key={f} tone={FLAG_TEXT[f].tone === "warn" ? "warn" : "bad"}>{FLAG_TEXT[f].title}</Pill>)}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {more && <div className="border-t border-line p-3 text-center"><Button size="sm" onClick={showOlder}>Show older</Button></div>}
          </Panel>
          {sel && <div className={cx("min-w-0", !picked && "hidden lg:block")}><Detail key={sel.id} item={sel} reload={reload} onBack={() => setSelId(null)} onDone={() => setSelId(null)} /></div>}
        </div>
      )}
    </div>
  );
}
