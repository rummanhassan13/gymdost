"use client";

import { Check, ChevronLeft, ChevronRight, MessageCircle, SkipForward, TriangleAlert, Undo2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { act, api, ApiError, refresh, useApi } from "@/lib/api";
import { displayPhone, timeAgo } from "@/lib/format";
import { messageLabel, type Counts, type NextResult, type Preview, type RemindResult, type SendItem, type SkipReason } from "@/lib/messages";
import { LANG_LABEL, REMINDERS, TEMPLATE_LABEL } from "@/lib/templates";
import { toast } from "@/lib/toast";
import type { TemplateKey } from "@/lib/types";
import { FootSheet, Part } from "./phone/form";
import { Nothing } from "./phone/kit";
import { usePhone } from "./phone/use-phone";
import { useCan, useCanWrite } from "./session";
import { Avatar, Button, cx, Field, inputCls, Modal, Panel, PanelHead } from "./ui";

const people = (n: number) => `${n} ${n === 1 ? "member" : "members"}`;
const refreshMessages = () => refresh("/api/messages", "/api/me", "/api/members");

/** A message the way it looks in WhatsApp. */
export function Bubble({ text, lang }: { text: string; lang?: string | null }) {
  return (
    <div className="flex justify-end rounded-[14px] bg-[#efeae2] p-4 app:rounded-[18px]">
      <div dir={lang === "ur" ? "rtl" : "ltr"} className={cx("max-w-[92%] whitespace-pre-line rounded-2xl rounded-br-md bg-[#dcf3e4] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#12321f] shadow-[0_1px_0_rgba(0,0,0,.06)] [overflow-wrap:anywhere] app:text-[16px]", lang === "ur" && "urdu text-right text-[15px] app:text-[17px]")}>
        {text}
      </div>
    </div>
  );
}

/**
 * Opens WhatsApp in a new tab. It is a real link and not a window opened by code: phones hand a tapped link to the
 * WhatsApp app and block windows that open later. `onOpen` runs at the same tap.
 *
 * It stays a new tab in the installed app too. Android gives a tapped wa.me link to WhatsApp and closes the tab it would
 * have opened. An iPhone may show WhatsApp's page over the app first: "Done" then leads back to this screen as it was,
 * while a link in the same tab would throw the screen away.
 */
function OpenWhatsApp({ url, busy, onOpen, children }: { url: string; busy: boolean; onOpen: () => void; children: React.ReactNode }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-disabled={busy}
      onClick={(e) => { if (busy) e.preventDefault(); else onOpen(); }}
      className={cx("flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-wa px-5 text-[15px] font-medium text-white hover:bg-[#186b42] app:h-14 app:rounded-[14px] app:text-[17px] app:transition-transform app:active:scale-[.98]", busy && "pointer-events-none opacity-45")}>
      <MessageCircle size={18} className="app:size-[21px]" /> {children}
    </a>
  );
}
const Warning = ({ children }: { children: React.ReactNode }) => (
  <p role="alert" className="flex gap-2 rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue app:rounded-[14px] app:px-4 app:text-[15px]"><TriangleAlert size={16} className="mt-0.5 shrink-0" /><span>{children}</span></p>
);

/* ---------- going through the list ---------- */

type Done = { id: string; name: string; how: "opened" | "skipped" | "failed" };
const DONE_TEXT: Record<Done["how"], string> = { opened: "opened in WhatsApp", skipped: "skipped", failed: "marked as not on WhatsApp" };

/**
 * A phone may stop the page the moment WhatsApp comes to the front, and with it an answer that was on its way. That is not
 * a lost connection: once the person is back, ask again. The server takes the same tap twice without marking it twice.
 */
async function acrossApps<T>(ask: () => Promise<T>): Promise<T> {
  let away = document.visibilityState === "hidden";
  const watch = () => { if (document.visibilityState === "hidden") away = true; };
  document.addEventListener("visibilitychange", watch);
  try {
    return await ask();
  } catch (e) {
    if (!away || !(e instanceof ApiError) || e.status !== 0) throw e;
    while (document.visibilityState === "hidden") await new Promise<void>((ok) => document.addEventListener("visibilitychange", () => ok(), { once: true }));
    await new Promise((ok) => setTimeout(ok, 400)); // the phone's internet needs a moment too
    return await ask();
  } finally { document.removeEventListener("visibilitychange", watch); }
}

/** Everything the sending window knows and does. The window on a computer and the screen on a phone only show it. */
function useSending(firstId?: string) {
  const [item, setItem] = useState<SendItem | null>(null);
  const [left, setLeft] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<Done | null>(null);
  const [opened, setOpened] = useState(0);
  const [warning, setWarning] = useState("");
  const [unsaved, setUnsaved] = useState(false);
  const current = useRef<string | null>(null);
  const working = useRef(false);

  const show = useCallback((r: NextResult) => {
    current.current = r.item?.id ?? null;
    setItem(r.item); setLeft(r.left); setUnsaved(false); setState(r.item ? "ready" : "empty");
  }, []);
  const next = useCallback(async () => {
    try { show(await acrossApps(() => api.post<NextResult>("/api/messages/next"))); } catch (e) {
      current.current = null; setItem(null); setState("error"); setWarning(e instanceof ApiError ? e.message : "The next message couldn't be loaded.");
    }
  }, [show]);

  useEffect(() => {
    void (async () => {
      if (!firstId) return next();
      try { const r = await api.post<NextResult>(`/api/messages/${firstId}`, { action: "claim" }); show(r); setLeft(0); } catch (e) {
        if (e instanceof ApiError) setWarning(e.message);
        await next();
      }
    })();
    return () => { if (current.current) void api.post(`/api/messages/${current.current}`, { action: "release" }, { keepalive: true }).catch(() => {}); };
  }, [firstId, next, show]);

  // Keep hold of the message while it is on screen, and check it again when the person comes back from WhatsApp.
  useEffect(() => {
    const renew = async () => {
      const id = current.current;
      if (!id || working.current || document.visibilityState !== "visible") return;
      try {
        const r = await api.post<NextResult>(`/api/messages/${id}`, { action: "claim" });
        if (current.current === id && !working.current) setItem(r.item);
      } catch (e) {
        if (current.current === id && !working.current && e instanceof ApiError && e.status === 409) await next();
      }
    };
    const t = setInterval(renew, 120_000);
    document.addEventListener("visibilitychange", renew);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", renew); };
  }, [next]);

  const run = async (fn: () => Promise<void>) => {
    if (working.current) return;
    working.current = true; setBusy(true);
    try { await fn(); } finally { working.current = false; setBusy(false); void refreshMessages(); }
  };
  const name = (i: SendItem) => i.memberName ?? "the owner";
  const settle = (i: SendItem, how: Done["how"]) => run(async () => {
    setWarning("");
    try {
      await acrossApps(() => api.post(`/api/messages/${i.id}`, how === "opened" ? { action: "open", shown: i.rev } : { action: how === "skipped" ? "skip" : "failed" }, { keepalive: true }));
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "error", "Something went wrong.");
      setWarning(err.message);
      if (err.code === "changed") setItem(err.data as SendItem);
      else if (err.status === 409 || err.status === 404) await next();
      else setUnsaved(how === "opened");
      return;
    }
    setLast({ id: i.id, name: name(i), how });
    if (how === "opened") setOpened((n) => n + 1);
    await next();
  });
  const undo = (d: Done) => run(async () => {
    try {
      await api.post(`/api/messages/${d.id}`, { action: "undo" });
      if (d.how === "opened") setOpened((n) => n - 1);
      setLast(null); setWarning("");
      if (current.current) await api.post(`/api/messages/${current.current}`, { action: "release" }).catch(() => {});
      show(await api.post<NextResult>(`/api/messages/${d.id}`, { action: "claim" }));
    } catch (e) { setWarning(e instanceof ApiError ? e.message : "That didn't work."); }
  });
  const lastFailed = (d: Done) => run(async () => {
    try { await api.post(`/api/messages/${d.id}`, { action: "failed" }); setLast({ ...d, how: "failed" }); setOpened((n) => n - 1); } catch (e) { setWarning(e instanceof ApiError ? e.message : "That didn't work."); }
  });
  const again = () => run(async () => { setWarning(""); setState("loading"); await next(); });
  return { item, left, state, busy, last, opened, warning, unsaved, settle, undo, lastFailed, again };
}

/** One message at a time until the list is empty. `firstId` starts with a chosen one. */
export function SendFlow({ firstId, onClose }: { firstId?: string; onClose: () => void }) {
  const s = useSending(firstId), phone = usePhone();
  return phone ? <SendPhone s={s} onClose={onClose} /> : <SendWide s={s} onClose={onClose} />;
}
type SendView = { s: ReturnType<typeof useSending>; onClose: () => void };

function SendWide({ s: { item, left, state, busy, last, opened, warning, unsaved, settle, undo, lastFailed, again }, onClose }: SendView) {
  return (
    <Modal open onClose={onClose} title={state === "ready" && left > 1 ? `${left} messages to send` : "Send on WhatsApp"} width={520}>
      <div className="space-y-4">
        {last && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-chalk px-3 py-2 text-[13px] text-ink-2" role="status">
            <span className="min-w-0 flex-1">{last.name}: {DONE_TEXT[last.how]}</span>
            {last.how === "opened" && <button className="underline disabled:opacity-45" disabled={busy} onClick={() => lastFailed(last)}>Not on WhatsApp</button>}
            <button className="inline-flex items-center gap-1 underline disabled:opacity-45" disabled={busy} onClick={() => undo(last)}><Undo2 size={13} /> Undo</button>
          </div>
        )}
        {warning && <Warning>{warning}</Warning>}

        {state === "loading" && <p className="py-10 text-center text-sm text-ink-3">Getting the next message…</p>}
        {state === "error" && <div className="py-6 text-center"><Button disabled={busy} onClick={again}>Try again</Button></div>}
        {state === "empty" && (
          <div className="py-6 text-center">
            <p className="font-medium">{opened ? "That was the last one" : "Nothing to send right now"}</p>
            <p className="mt-1 text-sm text-ink-3">{opened ? `You opened ${opened} ${opened === 1 ? "message" : "messages"}.` : "New receipts and reminders will show up here."}</p>
            <Button className="mt-4" variant="dark" onClick={onClose}>Close</Button>
          </div>
        )}
        {state === "ready" && item && (
          <>
            <div className="flex items-center gap-3">
              <Avatar name={item.memberName ?? "Owner"} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[17px] font-semibold">{item.memberName ?? "Your summary"}</p>
                <p className="text-xs text-ink-3">{displayPhone(item.phone)} · {messageLabel(item.template)} · {LANG_LABEL[item.lang]}</p>
              </div>
            </div>
            {item.badNumber && <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">Last time this number wasn&apos;t on WhatsApp.</p>}
            <Bubble text={item.body} lang={item.lang} />
            <OpenWhatsApp url={item.url} busy={busy} onOpen={() => settle(item, "opened")}>Open WhatsApp</OpenWhatsApp>
            <p className="text-center text-xs text-ink-3">WhatsApp opens with the message ready. Press send there, then come back for the next one.</p>
            {unsaved && <Button className="w-full" disabled={busy} onClick={() => settle(item, "opened")}>I sent it, mark it as done</Button>}
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={busy} onClick={() => settle(item, "skipped")}><SkipForward size={15} /> Skip</Button>
              <Button disabled={busy} onClick={() => settle(item, "failed")}>Not on WhatsApp</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** On a phone it fills the screen: whose turn it is, their message, and the button under the thumb. Coming back from WhatsApp, the next person is here. */
function SendPhone({ s: { item, left, state, busy, last, opened, warning, unsaved, settle, undo, lastFailed, again }, onClose }: SendView) {
  const ready = state === "ready" && item;
  const foot = ready ? (
    <div className="space-y-2">
      <OpenWhatsApp url={item.url} busy={busy} onOpen={() => settle(item, "opened")}>Open WhatsApp</OpenWhatsApp>
      {unsaved && <Button className="w-full" disabled={busy} onClick={() => settle(item, "opened")}><Check size={18} /> I sent it, mark it as done</Button>}
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={busy} onClick={() => settle(item, "skipped")}>Skip</Button>
        <Button className="!px-2" disabled={busy} onClick={() => settle(item, "failed")}>Not on WhatsApp</Button>
      </div>
    </div>
  ) : state === "error" ? <Button variant="dark" size="lg" className="w-full" disabled={busy} onClick={again}>Try again</Button>
    : state === "empty" ? <Button variant="dark" size="lg" className="w-full" onClick={onClose}>Close</Button> : undefined;
  const total = opened + left;
  return (
    <Part title={state === "ready" && left > 1 ? `${left} messages to send` : "Send on WhatsApp"} onClose={onClose} foot={foot}>
      {ready && total > 1 && <div aria-hidden className="mb-4 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full w-full origin-left rounded-full bg-marigold transition-transform duration-300" style={{ transform: `scaleX(${opened / total})` }} /></div>}
      {last && (
        <div role="status" className="mb-4 rounded-[18px] bg-paper px-4 pb-1.5 pt-3">
          <p className="flex gap-2 text-[15px] leading-snug">{last.how === "opened" && <Check size={18} aria-hidden className="mt-px shrink-0 text-paid" />}<span className="min-w-0"><bdi className="font-semibold">{last.name}</bdi>: {DONE_TEXT[last.how]}</span></p>
          <div className="flex flex-wrap gap-x-6">
            <button type="button" className="inline-flex min-h-11 items-center gap-1.5 text-[15px] font-medium text-ink-2 disabled:opacity-45" disabled={busy} onClick={() => undo(last)}><Undo2 size={16} aria-hidden /> Undo</button>
            {last.how === "opened" && <button type="button" className="min-h-11 text-[15px] font-medium text-ink-2 disabled:opacity-45" disabled={busy} onClick={() => lastFailed(last)}>Wasn&apos;t on WhatsApp</button>}
          </div>
        </div>
      )}
      {warning && <div className="mb-4"><Warning>{warning}</Warning></div>}
      {state === "loading" && <div role="status" aria-label="Getting the next message" className="space-y-4"><div className="flex items-center gap-3"><span className="wait size-[52px] rounded-full" /><span className="flex-1 space-y-2"><span className="wait block h-5 w-1/2 rounded-full" /><span className="wait block h-3.5 w-2/3 rounded-full" /></span></div><span className="wait block h-44 rounded-[18px]" /></div>}
      {state === "empty" && <Nothing title={opened ? "That was the last one" : "Nothing to send right now"} body={opened ? `You opened ${opened} ${opened === 1 ? "message" : "messages"}.` : "New receipts and reminders will show up here."} />}
      {ready && (
        <div key={item.id} className="screen-in">
          <div className="mb-4 flex items-center gap-3.5">
            <Avatar name={item.memberName ?? "Owner"} size={52} />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 font-display text-[23px] font-extrabold leading-[1.1] tracking-[-0.02em]"><bdi>{item.memberName ?? "Your summary"}</bdi></p>
              <p className="mt-1 text-[14px] leading-snug text-ink-3">{displayPhone(item.phone)}<br />{messageLabel(item.template)} · <bdi>{LANG_LABEL[item.lang]}</bdi></p>
            </div>
          </div>
          {item.badNumber && <p className="mb-4 rounded-[14px] bg-due-soft px-4 py-3 text-[15px] text-due">Last time this number wasn&apos;t on WhatsApp.</p>}
          <Bubble text={item.body} lang={item.lang} />
          <p className="mx-auto mt-3 max-w-[38ch] text-center text-[14px] leading-snug text-ink-3">WhatsApp opens with the message ready. Press send there, then come back for the next one.</p>
        </div>
      )}
    </Part>
  );
}

/** How many messages wait, and the button to go through them. */
export function SendNext() {
  const { data, error, reload } = useApi<Counts>("/api/messages/counts", { refreshInterval: 60_000 });
  const allowed = useCan("members"), canWrite = useCanWrite();
  const [open, setOpen] = useState(false);
  if (error && !data) return <Panel><PanelHead title="Messages to send" sub={error.message} action={<Button size="sm" onClick={() => reload()}>Try again</Button>} /></Panel>;
  const n = data?.toSend ?? 0;
  return (
    <Panel className="flex flex-wrap items-center gap-4 px-5 py-4">
      <MessageCircle size={22} className="shrink-0 text-wa" />
      <div className="min-w-[180px] flex-1">
        <p className="font-medium">{!data ? "Checking for messages…" : n ? `${n} ${n === 1 ? "message" : "messages"} to send` : "No messages waiting"}</p>
        <p className="text-sm text-ink-3">{!data ? " " : `${data.openedToday} opened in WhatsApp today`}</p>
      </div>
      {n > 0 && allowed && canWrite && <Button variant="wa" size="lg" className="max-sm:w-full" onClick={() => setOpen(true)}>Start sending</Button>}
      {open && <SendFlow onClose={() => { setOpen(false); void refreshMessages(); }} />}
    </Panel>
  );
}

/* ---------- reminding chosen members ---------- */

const SKIPPED: Record<SkipReason, [one: string, many: string]> = {
  not_agreed: ["hasn't agreed to WhatsApp messages", "haven't agreed to WhatsApp messages"],
  no_phone: ["has no phone number", "have no phone number"],
  frozen: ["is frozen", "are frozen"],
  left: ["has left the gym", "have left the gym"],
  nothing_due: ["has nothing to pay", "have nothing to pay"],
  doesnt_fit: ["has a due date that doesn't match this message", "have a due date that doesn't match this message"],
};

/** Reminds one or many members, each in their own language. Nobody gets a message they haven't agreed to. */
export function ReminderModal({ open, onClose, memberIds, initialTemplate }: { open: boolean; onClose: () => void; memberIds: string[]; initialTemplate?: TemplateKey }) {
  const [template, setTemplate] = useState<TemplateKey | "">(initialTemplate ?? "");
  const [data, setData] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const canWrite = useCanWrite(), phone = usePhone();
  const ids = memberIds.join(",");
  const single = memberIds.length === 1;
  const load = useCallback(async (quiet?: boolean) => {
    if (!quiet) setError("");
    try {
      const r = await api.post<Preview>("/api/messages/preview", { memberIds: ids.split(","), template: template || null });
      setData(r); setAt((i) => Math.min(i, Math.max(0, r.items.length - 1)));
    } catch (e) { setData(null); setError(e instanceof ApiError ? e.message : "The preview couldn't be loaded."); }
  }, [ids, template]);
  useEffect(() => { if (open && ids && canWrite) void load(); }, [open, ids, canWrite, load]);
  if (!open || !ids) return null;
  if (sending) return <SendFlow onClose={onClose} />;

  const item = data?.items[at];
  const waiting = !data && !error && canWrite;
  const n = data?.items.length ?? 0;
  const groups = Object.entries(Object.groupBy(data?.skipped ?? [], (s) => s.reason)) as [SkipReason, Preview["skipped"]][];
  const title = single ? `Remind ${data?.items[0]?.name ?? data?.skipped[0]?.name ?? "member"}` : `Remind ${memberIds.length} members`;

  const add = async (start: boolean) => {
    setBusy(true);
    const r = await act(() => api.post<RemindResult>("/api/messages/remind", { memberIds: ids.split(","), template: template || null }),
      start ? undefined : (x) => ({ title: x.added ? `${x.added} ${x.added === 1 ? "message" : "messages"} ready to send` : "Already on the list", body: "Send them from the WhatsApp page." }));
    setBusy(false);
    if (!r) return;
    if (start) setSending(true); else onClose();
  };
  const openNow = async () => {
    if (!item) return;
    setBusy(true); setError("");
    try {
      await api.post("/api/messages/remind", { memberId: item.memberId, template: item.template, shown: item.rev }, { keepalive: true });
      toast({ tone: "ok", title: `Opened in WhatsApp for ${item.name}`, body: "Press send there." });
      void refreshMessages();
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "This wasn't saved.");
      if (e instanceof ApiError && e.status === 409) await load(true);
      void refreshMessages();
    } finally { setBusy(false); }
  };

  const body = (
    <>
      {!canWrite && <Warning>You can look at this gym but not send messages.</Warning>}
      <Field label="Message">
        <select className={inputCls} value={template} disabled={busy} onChange={(e) => { setData(null); setAt(0); setTemplate(e.target.value as TemplateKey | ""); }}>
          <option value="">{single ? "The one that fits their due date" : "The one that fits each member's due date"}</option>
          {REMINDERS.map((k) => <option key={k} value={k}>{TEMPLATE_LABEL[k]}</option>)}
        </select>
      </Field>
      {error && <Warning>{error}</Warning>}
      {waiting && (phone ? <span role="status" aria-label="Writing the preview" className="wait block h-44 rounded-[18px]" /> : <p className="py-8 text-center text-sm text-ink-3">Writing the preview…</p>)}
      {item && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2 text-xs text-ink-3 app:text-[14px]">
            <span>{single ? "" : `${item.name} · `}{TEMPLATE_LABEL[item.template]} · <bdi>{LANG_LABEL[item.lang]}</bdi>{item.lastReminderAt && ` · last reminded ${timeAgo(item.lastReminderAt)}`}</span>
            {n > 1 && (
              <span className="flex shrink-0 items-center gap-1">
                <button className="rounded p-1 hover:bg-chalk disabled:opacity-40 app:flex app:size-11 app:items-center app:justify-center app:rounded-full app:bg-chalk" disabled={at === 0} onClick={() => setAt(at - 1)} aria-label="Previous member"><ChevronLeft size={16} /></button>
                {at + 1} of {n}
                <button className="rounded p-1 hover:bg-chalk disabled:opacity-40 app:flex app:size-11 app:items-center app:justify-center app:rounded-full app:bg-chalk" disabled={at === n - 1} onClick={() => setAt(at + 1)} aria-label="Next member"><ChevronRight size={16} /></button>
              </span>
            )}
          </div>
          <Bubble text={item.body} lang={item.lang} />
        </div>
      )}
      {groups.length > 0 && (
        <div className="space-y-1.5 rounded-[10px] border border-line px-3 py-2.5 text-sm text-ink-2 app:rounded-[14px] app:border-transparent app:bg-chalk app:px-4 app:py-3 app:text-[15px]">
          {!single && <p className="font-medium text-ink">{people(data!.skipped.length)} left out</p>}
          {groups.map(([reason, list]) => (
            <details key={reason}>
              <summary className={cx(list.length > 1 ? "cursor-pointer app:py-2" : "list-none")}>{list.length === 1 ? `${list[0].name} ${SKIPPED[reason][0]}` : `${list.length} ${SKIPPED[reason][1]}`}</summary>
              {list.length > 1 && <p className="mt-1 text-xs text-ink-3">{list.map((s) => s.name).join(", ")}</p>}
            </details>
          ))}
          {groups.some(([r]) => r === "not_agreed") && <p className="text-xs text-ink-3">Ask them, then turn on WhatsApp messages in their profile.</p>}
        </div>
      )}
    </>
  );
  // What can be done with it, the same on every screen
  const cancel = <Button className="app:flex-1" onClick={onClose}>{n ? "Cancel" : "Close"}</Button>;
  const can = n > 0 && canWrite;
  const now = single && item && canWrite && <OpenWhatsApp url={item.url} busy={busy} onOpen={openNow}>Open WhatsApp</OpenWhatsApp>;
  const later = can && <Button className="app:flex-1" disabled={busy} onClick={() => add(false)}>{single ? "Add to the list" : `Add ${n} to the list`}</Button>;
  const start = !single && can && <Button variant="wa" className="app:h-14 app:w-full app:text-[17px]" disabled={busy} onClick={() => add(true)}><MessageCircle size={16} /> Add and start sending</Button>;
  if (phone) return <FootSheet title={title} onClose={onClose} foot={<div className="space-y-2">{now}{start}<div className="flex gap-2">{cancel}{later}</div></div>}><div className="space-y-4">{body}</div></FootSheet>;
  return (
    <Modal open onClose={onClose} title={title} width={560}>
      <div className="space-y-4">
        {body}
        {single ? <div className="space-y-2">{now}<div className="flex justify-end gap-2">{cancel}{later}</div></div> : <div className="flex flex-wrap justify-end gap-2">{cancel}{later}{start}</div>}
      </div>
    </Modal>
  );
}
