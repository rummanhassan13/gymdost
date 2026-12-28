"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { create } from "zustand";
import { act, api, ApiError, refresh, useApi } from "@/lib/api";
import { timeIn, todayIn, zonedInstant } from "@/lib/dates";
import { by, fmtDate, pkr } from "@/lib/format";
import { blocks, REJECT_REASONS, type InboxFlag, type InboxItem, type InboxList, type InboxMethod } from "@/lib/inbox";
import { computeRenewal } from "@/lib/renewal";
import { TooBig, uploadForm } from "@/lib/shrink";
import { LANG_LABEL } from "@/lib/templates";
import { toast } from "@/lib/toast";
import { useCan, useCanWrite, useGym, useToday } from "./session";
import { Actions } from "./phone/sheet";
import { Button, Field, inputCls, Modal } from "./ui";

/* Payment screenshots: everything the wide inbox and the phone's Receipts screen share. The rules live here, the looks in the two screens. */

export const VIA = { link: "Payment link", desk: "Added at the desk", whatsapp: "WhatsApp" } as const;
export const busyReading = (i: InboxItem) => i.status === "pending" && (i.readStatus === "waiting" || i.readStatus === "reading");
export const who = (i: InboxItem) => i.member?.name ?? (i.via === "desk" ? i.senderName ?? "Not matched yet" : i.senderName || i.fromName || "Not matched yet");
export const readingLine = (i: InboxItem) => busyReading(i) ? "Reading the picture. You can also type it in yourself." : i.readBy === "hand" ? "Typed in by staff" : i.readStatus === "failed" ? "Couldn't be read. Type it in from the picture." : "Read from the picture. Compare it before you confirm.";
export const sureLine = (i: InboxItem) => i.readBy !== "hand" && i.confidence !== null && i.readStatus === "done" ? (i.confidence >= 0.85 ? "Read clearly" : i.confidence >= 0.6 ? "Some parts unclear" : "Hard to read") : null;
export const usedLine = (f: InboxFlag, usedFor: string | null) => (usedFor && ["used", "used_reversed", "similar_id"].includes(f) ? ` Used for ${usedFor}.` : "");
/** What became of an answered one, and whether that counts as good news. */
export const endLine = (i: InboxItem) => ({
  good: i.status === "confirmed" && !i.payment?.reversed,
  text: i.status === "confirmed" ? `Confirmed${by(i.resolvedName)}, receipt ${i.payment?.receiptNo}${i.payment?.reversed ? ". The owner reversed this payment later." : ""}` : `Rejected${by(i.resolvedName)}${i.rejectReason ? `: ${i.rejectReason}` : ""}`,
});

/* ---------- the list ---------- */
export type InboxTab = "pending" | "done";
export function useInbox() {
  const [tab, setTab] = useState<InboxTab>("pending");
  const open = useApi<InboxList>("/api/inbox", { refreshInterval: (d?: InboxList) => (d?.items.some(busyReading) ? 3_000 : 30_000) });
  const done = useApi<InboxList>(tab === "done" ? "/api/inbox?status=done" : null);
  const [older, setOlder] = useState<InboxItem[]>([]);
  const [next, setNext] = useState<string | null | undefined>(undefined);
  const { data, error, reload } = tab === "pending" ? open : done;
  const list = useMemo(() => {
    const now = data?.items ?? [];
    return tab === "pending" ? now : [...now, ...older.filter((o) => !now.some((x) => x.id === o.id))];
  }, [data, older, tab]);
  const more = tab === "done" ? (next === undefined ? data?.next : next) : null;
  const switchTab = (v: InboxTab) => { setTab(v); setOlder([]); setNext(undefined); };
  const showOlder = async () => {
    const r = await act(() => api.get<InboxList>(`/api/inbox?status=done&before=${encodeURIComponent(more!)}`));
    if (r) { setOlder((o) => [...o, ...r.items]); setNext(r.next); }
  };
  return { tab, switchTab, list, data, error, reload, pending: open.data?.pending ?? 0, more: !!more, showOlder };
}

/* ---------- adding pictures ---------- */
/** How many pictures are still on their way. Kept outside the screens: closing the sheet or moving to another screen doesn't stop an upload. */
const useSending = create<{ left: number }>(() => ({ left: 0 }));
export const useLeft = () => useSending((s) => s.left);

/** Sends pictures to the inbox one by one, says what happened, and answers with the last one added (null when none was). */
export async function addReceipts(files: File[]): Promise<string | null> {
  const pics = files.filter((f) => f.type.startsWith("image/") || !f.type).slice(0, 10);
  if (!pics.length) { toast({ tone: "warn", title: "Choose a picture: JPG, PNG or WebP." }); return null; }
  let last: string | null = null, added = 0;
  useSending.setState((s) => ({ left: s.left + pics.length }));
  for (const f of pics) {
    try { last = (await api.post<{ id: string }>("/api/inbox", await uploadForm(f))).id; added++; } catch (e) {
      toast({ tone: "warn", title: e instanceof ApiError || e instanceof TooBig ? e.message : "The picture couldn't be added. Try again." });
    }
    useSending.setState((s) => ({ left: s.left - 1 }));
  }
  if (last) { await refresh(); toast({ tone: "ok", title: added > 1 ? "Screenshots added" : "Screenshot added", body: "Reading it now." }); }
  return last;
}

/* Never image/heic here: iPhones hand over a JPG when it isn't asked for. */
const ACCEPT = "image/jpeg,image/png,image/webp";
/**
 * Choosing pictures. Two doors, because newer Android phones no longer offer the camera when a page asks for pictures:
 * `photos` opens the photo library (several at once), `camera` goes straight to the camera. Put `inputs` anywhere on the screen.
 */
export function useReceiptPicker(onFiles: (files: File[]) => void) {
  const library = useRef<HTMLInputElement>(null), shoot = useRef<HTMLInputElement>(null);
  const took = (e: React.ChangeEvent<HTMLInputElement>) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) onFiles(f); };
  const inputs = (
    <>
      <input ref={library} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-label="Choose from photos" onChange={took} />
      <input ref={shoot} type="file" accept={ACCEPT} capture="environment" className="sr-only" tabIndex={-1} aria-label="Take a photo" onChange={took} />
    </>
  );
  return { inputs, photos: () => library.current?.click(), camera: () => shoot.current?.click() };
}

/** Pasting a picture anywhere on the screen adds it. */
export function usePaste(on: boolean, add: (files: File[]) => void) {
  const latest = useRef(add);
  useEffect(() => { latest.current = add; });
  useEffect(() => {
    if (!on) return;
    const paste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); latest.current(files); }
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  }, [on]);
}

/* ---------- one screenshot ---------- */
type Draft = { amount?: string; txnId?: string; paid?: string; method?: InboxMethod };
export interface Said { title: string; body?: string }

/** Everything about checking one screenshot: what was typed, the warnings, what confirming would do, and the answers. */
export function useReceipt(item: InboxItem, { reload, onDone }: { reload: () => Promise<unknown>; onDone: (said: Said) => void }) {
  const gym = useGym(), today = useToday(), canWrite = useCanWrite();
  const canDesk = useCan("inbox") && canWrite, canAccept = useCan("override");
  const [draft, setDraft] = useState<Draft>({});
  const [extra, setExtra] = useState<InboxFlag[]>([]);
  const [busy, setBusy] = useState(false);
  const [accept, setAccept] = useState(false);
  const [why, setWhy] = useState("");

  const m = item.member;
  const amount = draft.amount ?? (item.amount === null ? "" : String(item.amount));
  const txnId = draft.txnId ?? item.txnId ?? "";
  const paid = draft.paid ?? (item.paidOn ? `${todayIn(gym.timezone, new Date(item.paidOn))}T${timeIn(gym.timezone, new Date(item.paidOn))}` : "");
  const method: InboxMethod | "" = draft.method ?? item.method ?? "";
  const n = Number(amount) || 0;
  const paidOn = paid ? zonedInstant(paid.slice(0, 10), paid.slice(11, 16) || "12:00", gym.timezone).toISOString() : null;
  const flags = [...item.flags, ...extra.filter((f) => !item.flags.includes(f))].filter((f) => !(draft.amount !== undefined && (f === "short" || f === "more")));
  const stop = blocks(flags);
  const pending = item.status === "pending";
  const plan = m && n > 0 ? computeRenewal({ amount: n, price: m.price, months: m.months, credit: m.credit, dueDate: m.dueDate, anchorDay: m.anchorDay, lapsed: m.status === "lapsed", today, acceptShort: accept && canAccept }) : null;
  const short = !!m && n > 0 && n + m.credit < m.price;
  const first = m?.name.split(" ")[0] ?? "";
  const missing = !m ? "Pick the member first." : !n ? "Enter the amount." : !txnId.trim() ? "Enter the transaction ID." : !method ? "Choose how it was paid." : short && accept && canAccept && why.trim().length < 3 ? "Say why you're accepting less." : null;
  const until = plan?.cycles ? fmtDate(plan.periodTo, { day: "numeric", month: "long" }) : null;
  const effect = !m || !plan ? null
    : plan.cycles
      ? `Confirming renews ${first} until ${until}${m.status === "frozen" ? ". The door stays closed until the freeze ends" : plan.periodTo >= today ? " and turns door access on" : ""}.${plan.creditAfter > 0 ? ` ${pkr(plan.creditAfter)} is kept for the next fee.` : ""}${m.optIn ? ` A receipt message in ${LANG_LABEL[m.lang]} will be ready to send.` : ""}`
      : `Confirming keeps ${pkr(n)} as part payment. ${pkr(plan.short)} is still due and the due date stays ${fmtDate(m.dueDate)}.`;

  const save = async (patch: Record<string, unknown>, clear?: keyof Draft) => {
    const ok = await act(() => api.patch(`/api/inbox/${item.id}`, patch));
    if (ok) { await reload(); if (clear) setDraft((d) => ({ ...d, [clear]: undefined })); }
    return ok;
  };
  const type = (d: Draft) => setDraft((was) => ({ ...was, ...d }));
  /** Leaving a box saves it, when it changed. */
  const leave = {
    amount: () => { if (draft.amount !== undefined && Number(draft.amount || 0) !== (item.amount ?? 0)) void save({ amount: n || null }, "amount"); },
    txnId: () => { if (draft.txnId !== undefined && draft.txnId.trim() !== (item.txnId ?? "")) void save({ txnId: draft.txnId.trim() || null }, "txnId"); },
    paid: () => { if (draft.paid !== undefined) void save({ paidOn }, "paid"); },
  };
  const pickMethod = (v: InboxMethod) => { type({ method: v }); void save({ method: v }, "method"); };

  const confirm = async () => {
    if (!m || missing) return;
    setBusy(true);
    try {
      const r = await api.post<{ receiptNo: number; renewed: boolean; dueDate: string; short: number; messageId: string | null }>(`/api/inbox/${item.id}/confirm`, {
        memberId: m.id, amount: n, method, txnId: txnId.trim(), paidOn, acceptShort: short && accept && canAccept ? true : undefined, acceptReason: accept && why.trim() ? why.trim() : undefined, seen: flags,
      });
      onDone({
        title: `${pkr(n)} recorded for ${m.name}, receipt ${r.receiptNo}`,
        body: `${r.renewed ? `Paid until ${fmtDate(r.dueDate, { day: "numeric", month: "long" })}.` : `${pkr(r.short)} is still due.`}${r.messageId ? " A receipt message is ready to send under WhatsApp." : ""}`,
      });
    } catch (e) {
      toast({ tone: "warn", title: e instanceof ApiError ? e.message : "Something went wrong. Try again." });
      if (e instanceof ApiError && e.code === "new_warning") setExtra(e.data?.flags ?? []);
      setBusy(false); // after a success the button stays off until the item leaves the list
    } finally {
      void refresh();
    }
  };
  const reject = async (reason: string) => {
    setBusy(true);
    const ok = await act(() => api.post(`/api/inbox/${item.id}/reject`, { reason }));
    setBusy(false);
    if (ok) onDone({ title: "Screenshot rejected", body: "Nothing was recorded." });
    return !!ok;
  };
  const reopen = async () => {
    setBusy(true);
    if (await act(() => api.post(`/api/inbox/${item.id}/reopen`))) onDone({ title: "Back in the inbox" });
    setBusy(false);
  };
  return {
    /** How many warnings only came up on confirming. */
    late: extra.length,
    today, canDesk, canAccept, busy, m, n, amount, txnId, paid, method, flags, stop, pending, plan, short, missing, until, effect, accept, setAccept, why, setWhy,
    type, leave, pickMethod, pickMember: (id: string) => save({ memberId: id }), confirm, reject, reopen, canReopen: canDesk && (item.status === "rejected" || !!item.payment?.reversed),
  };
}
export type ReceiptCheck = ReturnType<typeof useReceipt>;

/** Asks why. The member sees the answer. */
export function RejectModal({ check, onClose }: { check: Pick<ReceiptCheck, "busy" | "reject">; onClose: () => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal open onClose={onClose} title="Reject this screenshot" width={460}>
      <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (reason.trim().length >= 3 && !check.busy && await check.reject(reason.trim())) onClose(); }}>
        <div className="flex flex-wrap gap-2">
          {REJECT_REASONS.map((r) => <Button key={r} type="button" size="sm" aria-pressed={reason === r} className="h-auto min-h-8 whitespace-normal py-1.5 text-left app:!h-auto app:min-h-12 app:w-full app:justify-start app:!whitespace-normal app:px-4 app:text-[16px]" variant={reason === r ? "dark" : "outline"} onClick={() => setReason(r)}>{r}</Button>)}
        </div>
        <Field label="Reason" hint="The member sees this on their fee page."><input className={inputCls} value={reason} maxLength={200} enterKeyHint="done" onChange={(e) => setReason(e.target.value)} /></Field>
        <Actions>
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="danger" disabled={check.busy || reason.trim().length < 3}>Reject screenshot</Button>
        </Actions>
      </form>
    </Modal>
  );
}
