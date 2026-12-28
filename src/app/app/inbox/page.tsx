"use client";

import { AlertTriangle, ArrowLeft, Check, CheckCircle2, Info, Plus, ScanText, Undo2, UploadCloud, X, ZoomIn, ZoomOut } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MemberPicker } from "@/components/gym";
import { useCan, useCanDo, useCanWrite, useGym, useToday } from "@/components/session";
import { Avatar, Button, Empty, Field, inputCls, Modal, PageHead, Panel, Pill, StatusBadge, Tabs, cx } from "@/components/ui";
import { act, api, ApiError, refresh, useApi } from "@/lib/api";
import { timeIn, todayIn, zonedInstant } from "@/lib/dates";
import { by, digitsOnly, displayPhone, fmtDate, fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { blocks, FLAG_TEXT, INBOX_METHODS, looksClean, REJECT_REASONS, type InboxFlag, type InboxItem, type InboxList, type InboxMethod } from "@/lib/inbox";
import { computeRenewal } from "@/lib/renewal";
import { TooBig, uploadForm } from "@/lib/shrink";
import { LANG_LABEL } from "@/lib/templates";
import { toast } from "@/lib/toast";
import { METHOD_LABEL } from "@/lib/types";

const VIA = { link: "Payment link", desk: "Added at the desk", whatsapp: "WhatsApp" } as const;
const busyReading = (i: InboxItem) => i.status === "pending" && (i.readStatus === "waiting" || i.readStatus === "reading");
const who = (i: InboxItem) => i.member?.name ?? (i.via === "desk" ? i.senderName ?? "Not matched yet" : i.senderName || i.fromName || "Not matched yet");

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
            <p>{FLAG_TEXT[f].body}{usedFor && ["used", "used_reversed", "similar_id"].includes(f) && ` Used for ${usedFor}.`}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------- one screenshot ---------- */
type Draft = { amount?: string; txnId?: string; paid?: string; method?: InboxMethod };

function Detail({ item, onDone, onBack, reload }: { item: InboxItem; onDone: () => void; onBack: () => void; reload: () => Promise<unknown> }) {
  const gym = useGym();
  const today = useToday();
  const canWrite = useCanWrite();
  const canDesk = useCan("inbox") && canWrite;
  const canAccept = useCan("override");
  const [draft, setDraft] = useState<Draft>({});
  const [extra, setExtra] = useState<InboxFlag[]>([]);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [accept, setAccept] = useState(false);
  const [why, setWhy] = useState("");

  const m = item.member;
  const amount = draft.amount ?? (item.amount === null ? "" : String(item.amount));
  const txnId = draft.txnId ?? item.txnId ?? "";
  const paid = draft.paid ?? (item.paidOn ? `${todayIn(gym.timezone, new Date(item.paidOn))}T${timeIn(gym.timezone, new Date(item.paidOn))}` : "");
  const method = draft.method ?? item.method ?? "";
  const n = Number(amount) || 0;
  const paidOn = paid ? zonedInstant(paid.slice(0, 10), paid.slice(11, 16) || "12:00", gym.timezone).toISOString() : null;
  const flags = [...item.flags, ...extra.filter((f) => !item.flags.includes(f))].filter((f) => !(draft.amount !== undefined && (f === "short" || f === "more")));
  const stop = blocks(flags);
  const pending = item.status === "pending";
  const plan = m && n > 0 ? computeRenewal({ amount: n, price: m.price, months: m.months, credit: m.credit, dueDate: m.dueDate, anchorDay: m.anchorDay, lapsed: m.status === "lapsed", today, acceptShort: accept && canAccept }) : null;
  const short = !!m && n > 0 && n + m.credit < m.price;
  const first = m?.name.split(" ")[0] ?? "";
  const missing = !m ? "Pick the member first." : !n ? "Enter the amount." : !txnId.trim() ? "Enter the transaction ID." : !method ? "Choose how it was paid." : short && accept && canAccept && why.trim().length < 3 ? "Say why you're accepting less." : null;

  const save = async (patch: Record<string, unknown>, clear?: keyof Draft) => {
    const ok = await act(() => api.patch(`/api/inbox/${item.id}`, patch));
    if (ok) { await reload(); if (clear) setDraft((d) => ({ ...d, [clear]: undefined })); }
    return ok;
  };
  const confirm = async () => {
    if (!m || missing) return;
    setBusy(true);
    try {
      const r = await api.post<{ receiptNo: number; renewed: boolean; dueDate: string; short: number; messageId: string | null }>(`/api/inbox/${item.id}/confirm`, {
        memberId: m.id, amount: n, method, txnId: txnId.trim(), paidOn, acceptShort: short && accept && canAccept ? true : undefined, acceptReason: accept && why.trim() ? why.trim() : undefined, seen: flags,
      });
      toast({
        tone: "ok", title: `${pkr(n)} recorded for ${m.name}, receipt ${r.receiptNo}`,
        body: `${r.renewed ? `Paid until ${fmtDate(r.dueDate, { day: "numeric", month: "long" })}.` : `${pkr(r.short)} is still due.`}${r.messageId ? " A receipt message is ready to send under WhatsApp." : ""}`,
      });
      onDone();
    } catch (e) {
      toast({ tone: "warn", title: e instanceof ApiError ? e.message : "Something went wrong. Try again." });
      if (e instanceof ApiError && e.code === "new_warning") setExtra(e.data?.flags ?? []);
      setBusy(false); // after a success the button stays off until the item leaves the list
    } finally {
      void refresh();
    }
  };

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
            {busyReading(item) ? "Reading the picture. You can also type it in yourself." : item.readBy === "hand" ? "Typed in by staff" : item.readStatus === "failed" ? "Couldn't be read. Type it in from the picture." : "Read from the picture. Compare it before you confirm."}
            {item.readBy !== "hand" && item.confidence !== null && item.readStatus === "done" && <span className="ml-auto text-xs text-ink-3">{item.confidence >= 0.85 ? "Read clearly" : item.confidence >= 0.6 ? "Some parts unclear" : "Hard to read"}</span>}
          </div>

          {pending && canDesk ? (
            <div className="mt-3 grid gap-3 rounded-[12px] border border-line p-4 sm:grid-cols-2">
              <Field label="Amount (PKR)">
                <input className={inputCls} inputMode="numeric" value={amount} onChange={(e) => setDraft((d) => ({ ...d, amount: digitsOnly(e.target.value).slice(0, 8) }))}
                  onBlur={() => { if (draft.amount !== undefined && Number(draft.amount || 0) !== (item.amount ?? 0)) void save({ amount: n || null }, "amount"); }} />
              </Field>
              <Field label="Paid by">
                <select className={inputCls} value={method} onChange={(e) => { const v = e.target.value as InboxMethod; setDraft((d) => ({ ...d, method: v })); void save({ method: v }, "method"); }}>
                  {!method && <option value="">Choose</option>}
                  {INBOX_METHODS.map((k) => <option key={k} value={k}>{METHOD_LABEL[k]}</option>)}
                </select>
              </Field>
              <Field label="Transaction ID">
                <input className={inputCls} value={txnId} autoComplete="off" spellCheck={false} onChange={(e) => setDraft((d) => ({ ...d, txnId: e.target.value.slice(0, 60) }))}
                  onBlur={() => { if (draft.txnId !== undefined && draft.txnId.trim() !== (item.txnId ?? "")) void save({ txnId: draft.txnId.trim() || null }, "txnId"); }} />
              </Field>
              <Field label="Paid on">
                <input className={inputCls} type="datetime-local" value={paid} max={`${today}T23:59`} onChange={(e) => setDraft((d) => ({ ...d, paid: e.target.value }))}
                  onBlur={() => { if (draft.paid !== undefined) void save({ paidOn }, "paid"); }} />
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
                    <Button size="sm" onClick={() => void save({ memberId: s.id })}>Choose</Button>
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
                    {plan.cycles
                      ? `Confirming renews ${first} until ${fmtDate(plan.periodTo, { day: "numeric", month: "long" })}${m.status === "frozen" ? ". The door stays closed until the freeze ends" : plan.periodTo >= today ? " and turns door access on" : ""}.${plan.creditAfter > 0 ? ` ${pkr(plan.creditAfter)} is kept for the next fee.` : ""}${m.optIn ? ` A receipt message in ${LANG_LABEL[m.lang]} will be ready to send.` : ""}`
                      : `Confirming keeps ${pkr(n)} as part payment. ${pkr(plan.short)} is still due and the due date stays ${fmtDate(m.dueDate)}.`}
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
                  <Button variant="dark" size="lg" disabled={busy || stop || !!missing} onClick={confirm}><Check size={18} /> {busy ? "Recording…" : n ? `Confirm ${pkr(n)}` : "Confirm"}</Button>
                </div>
                {(stop || missing) && <p className={cx("mt-2 text-right text-xs", stop ? "text-overdue" : "text-ink-3")}>{stop ? "You can't confirm this: the transaction ID was already used." : missing}</p>}
              </>
            ) : <p className="mt-5 text-sm text-ink-3">You can look at this but not confirm it.</p>
          ) : (
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <p className={cx("flex items-center gap-2 text-sm", item.status === "confirmed" && !item.payment?.reversed ? "text-paid" : "text-overdue")}>
                {item.status === "confirmed" && !item.payment?.reversed ? <CheckCircle2 size={16} className="shrink-0" /> : <X size={16} className="shrink-0" />}
                <span>
                  {item.status === "confirmed" ? `Confirmed${by(item.resolvedName)}, receipt ${item.payment?.receiptNo}${item.payment?.reversed ? ". The owner reversed this payment later." : ""}` : `Rejected${by(item.resolvedName)}${item.rejectReason ? `: ${item.rejectReason}` : ""}`}
                  {item.resolvedAt && <span className="block text-xs text-ink-3">{fmtDateTime(item.resolvedAt)}</span>}
                </span>
              </p>
              {canDesk && (item.status === "rejected" || item.payment?.reversed) && (
                <Button disabled={busy} onClick={async () => { setBusy(true); if (await act(() => api.post(`/api/inbox/${item.id}/reopen`), { title: "Back in the inbox" })) onDone(); setBusy(false); }}><Undo2 size={16} /> Put back in the inbox</Button>
              )}
            </div>
          )}
        </div>
      </div>

      <Modal open={rejecting} onClose={() => setRejecting(false)} title="Reject this screenshot" width={460}>
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const ok = await act(() => api.post(`/api/inbox/${item.id}/reject`, { reason: reason.trim() }), { title: "Screenshot rejected", body: "Nothing was recorded." });
          setBusy(false);
          if (ok) { setRejecting(false); onDone(); }
        }}>
          <div className="flex flex-wrap gap-2">
            {REJECT_REASONS.map((r) => <Button key={r} type="button" size="sm" className="h-auto min-h-8 whitespace-normal py-1.5 text-left" variant={reason === r ? "dark" : "outline"} onClick={() => setReason(r)}>{r}</Button>)}
          </div>
          <Field label="Reason" hint="The member sees this on their fee page."><input className={inputCls} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2">
            <Button type="button" onClick={() => setRejecting(false)}>Cancel</Button>
            <Button type="submit" variant="danger" disabled={busy || reason.trim().length < 3}>Reject screenshot</Button>
          </div>
        </form>
      </Modal>
      <Modal open={picking} onClose={() => setPicking(false)} title="Who is this payment for?" width={480}>
        <MemberPicker autoFocus onPick={async (x) => { if (await save({ memberId: x.id })) setPicking(false); }} />
      </Modal>
    </Panel>
  );
}

/* ---------- the page ---------- */
export default function InboxPage() {
  const canAdd = useCanDo("inbox");
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const open = useApi<InboxList>("/api/inbox", { refreshInterval: (d?: InboxList) => (d?.items.some(busyReading) ? 3_000 : 30_000) });
  const done = useApi<InboxList>(tab === "done" ? "/api/inbox?status=done" : null);
  const [older, setOlder] = useState<InboxItem[]>([]);
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const { data, error, reload } = tab === "pending" ? open : done;
  const list = useMemo(() => {
    const now = data?.items ?? [];
    return tab === "pending" ? now : [...now, ...older.filter((o) => !now.some((x) => x.id === o.id))];
  }, [data, older, tab]);
  const more = next === undefined ? data?.next : next;
  const [selId, setSelId] = useState<string | null>(null);
  const sel = list.find((i) => i.id === selId) ?? list[0];
  const picked = !!selId && sel?.id === selId; // on a phone, the list and the details take turns
  const [sending, setSending] = useState(0);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const switchTab = (v: "pending" | "done") => { setTab(v); setSelId(null); setOlder([]); setNext(undefined); };

  const add = useCallback(async (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith("image/") || !f.type).slice(0, 10);
    if (!pics.length) return void toast({ tone: "warn", title: "Choose a picture: JPG, PNG or WebP." });
    let last: string | null = null;
    for (const [i, f] of pics.entries()) {
      setSending(pics.length - i);
      try { last = (await api.post<{ id: string }>("/api/inbox", await uploadForm(f))).id; } catch (e) {
        toast({ tone: "warn", title: e instanceof ApiError || e instanceof TooBig ? e.message : "The picture couldn't be added. Try again." });
      }
    }
    setSending(0);
    if (last) { setTab("pending"); await refresh(); setSelId(last); toast({ tone: "ok", title: pics.length > 1 ? "Screenshots added" : "Screenshot added", body: "Reading it now." }); }
  }, []);

  useEffect(() => {
    if (!canAdd) return;
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); void add(files); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [add, canAdd]);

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
        <Tabs value={tab} onChange={switchTab} items={[{ value: "pending", label: `To check (${open.data?.pending ?? 0})` }, { value: "done", label: "Done" }]} />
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
            {tab === "done" && more && (
              <div className="border-t border-line p-3 text-center">
                <Button size="sm" onClick={async () => { const r = await act(() => api.get<InboxList>(`/api/inbox?status=done&before=${encodeURIComponent(more)}`)); if (r) { setOlder((o) => [...o, ...r.items]); setNext(r.next); } }}>Show older</Button>
              </div>
            )}
          </Panel>
          {sel && <div className={cx("min-w-0", !picked && "hidden lg:block")}><Detail key={sel.id} item={sel} reload={reload} onBack={() => setSelId(null)} onDone={() => setSelId(null)} /></div>}
        </div>
      )}
    </div>
  );
}
