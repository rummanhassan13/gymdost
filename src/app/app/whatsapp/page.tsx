"use client";

import { ChevronDown, MessageCircle, Search, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { Bubble, SendFlow, SendNext } from "@/components/messages";
import { WhatsAppPhone } from "@/components/phone/screens/WhatsApp";
import { usePhone } from "@/components/phone/use-phone";
import { useCan, useCanWrite } from "@/components/session";
import { Avatar, Button, cx, Empty, Field, inputCls, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import { HISTORY_FILTERS, historyPath, HOW_IT_WORKS, outcome, useHistoryFilter, useMissing, useSchedule, useSkip, useUndo, useWording } from "@/components/whatsapp";
import { useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, timeAgo } from "@/lib/format";
import { messageLabel, type AnyTemplate, type Counts, type History, type HistoryItem, type Reach, type ToSend } from "@/lib/messages";
import { LANG_LABEL, TEMPLATE_LABEL, TEMPLATE_VARS } from "@/lib/templates";
import type { Lang, TemplateKey } from "@/lib/types";

const LoadError = ({ message, retry }: { message: string; retry: () => void }) => <Empty title="This couldn't be loaded" body={message} action={<Button size="sm" onClick={() => retry()}>Try again</Button>} />;
const Loading = () => <p className="px-5 py-8 text-center text-sm text-ink-3">Loading…</p>;

/* ---------- to send ---------- */

function ToSendList({ onOpen, onMember }: { onOpen: (id: string) => void; onMember: (id: string) => void }) {
  const { data, error, reload } = useApi<ToSend>("/api/messages?view=todo", { refreshInterval: 60_000 });
  const canWrite = useCanWrite(), { busy, skip } = useSkip();
  const [all, setAll] = useState(false);
  if (error && !data) return <Panel><LoadError message={error.message} retry={reload} /></Panel>;
  if (!data) return <Panel><Loading /></Panel>;
  const shown = all ? data.items : data.items.slice(0, 15);
  return (
    <>
      {data.summary && (
        <Panel>
          <PanelHead title="Your evening summary" sub={`Only you can see this. It goes to ${displayPhone(data.summary.phone)}.`} />
          <div className="space-y-3 p-5">
            <Bubble text={data.summary.body} />
            {canWrite && <div className="flex flex-wrap gap-2"><Button variant="wa" onClick={() => onOpen(data.summary!.id)}><MessageCircle size={16} /> Send to my phone</Button><Button disabled={busy === data.summary.id} onClick={() => skip(data.summary!)}>Not needed</Button></div>}
          </div>
        </Panel>
      )}
      <Panel className="overflow-hidden">
        <PanelHead title="To send" sub="Receipts come first, then the longest overdue. The text always uses the latest fee and date." />
        {data.items.length === 0 ? <Empty title="Everything is sent" body="Receipts appear here when you record a payment. Reminders appear once a day." /> : (
          <ul className="divide-y divide-line">
            {shown.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <button className="flex min-w-0 flex-1 basis-[220px] items-center gap-3 text-left" onClick={() => onMember(i.memberId!)}>
                  <Avatar name={i.memberName!} size={34} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{i.memberName}</span>
                    <span className="block text-xs text-ink-3">{messageLabel(i.template)} · <bdi>{LANG_LABEL[i.lang]}</bdi> · {i.automatic ? "ready" : `added by ${i.createdBy}`} {timeAgo(i.createdAt)}</span>
                  </span>
                </button>
                {i.takenBy && <Pill tone="info">{i.takenBy} is sending this</Pill>}
                {i.badNumber && <Pill tone="warn">Wasn&apos;t on WhatsApp last time</Pill>}
                {canWrite && (
                  <span className="flex gap-1">
                    <Button size="sm" variant="wa" disabled={!!i.takenBy} onClick={() => onOpen(i.id)} aria-label={`Send to ${i.memberName}`}>Send</Button>
                    <Button size="sm" variant="ghost" disabled={!!i.takenBy || busy === i.id} onClick={() => skip(i)} aria-label={`Skip ${i.memberName}`}>Skip</Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {data.items.length > shown.length && <button className="w-full border-t border-line py-3 text-sm font-medium text-ink-2 hover:bg-chalk" onClick={() => setAll(true)}>Show all {data.items.length}</button>}
      </Panel>
    </>
  );
}

/* ---------- wording ---------- */

function WordingEditor() {
  const { data, error, reload, owner, editable, busy, box, key, setKey, lang, setLang, saved, text, type, insert, save, forget, unsaved, dirty, problem, tip, preview } = useWording();
  if (error && !data) return <Panel><LoadError message={error.message} retry={reload} /></Panel>;
  if (!saved) return <Panel><Loading /></Panel>;
  const dot = (on: boolean) => on && <span className="ml-1.5 inline-block size-1.5 rounded-full bg-marigold align-middle" title="Not saved yet" />;

  return (
    <Panel>
      <PanelHead title="What messages say" sub={owner ? "Each member gets the message in their own language." : "Each member gets the message in their own language. Only the owner can change the wording."} action={saved.custom ? <Pill tone="info">Your wording</Pill> : <Pill>Standard</Pill>} />
      <div className="space-y-4 p-5">
        <Tabs value={key} onChange={setKey} items={(Object.keys(TEMPLATE_LABEL) as TemplateKey[]).map((k) => ({ value: k, label: <>{TEMPLATE_LABEL[k]}{dot(unsaved(k))}</> }))} />
        <Tabs value={lang} onChange={setLang} items={(Object.keys(LANG_LABEL) as Lang[]).map((l) => ({ value: l, label: <><bdi>{LANG_LABEL[l]}</bdi>{dot(unsaved(key, l))}</> }))} />
        <div>
          <Field label="Text" hint={editable ? "Words in {curly brackets} are filled in for each member. Tap one to add it." : undefined}>
            <textarea ref={box} className={cx(inputCls, "h-36 py-2 leading-relaxed", lang === "ur" && "urdu h-52 text-right")} dir={lang === "ur" ? "rtl" : "ltr"} value={text} readOnly={!editable} maxLength={1000}
              onChange={(e) => type(e.target.value)} />
          </Field>
          {editable && <div className="mt-2 flex flex-wrap gap-1.5">{TEMPLATE_VARS[key].map((w) => <button key={w} type="button" className="rounded-full border border-line px-2.5 py-1 font-mono text-xs text-ink-2 hover:bg-chalk" onClick={() => insert(w)}>{`{${w}}`}</button>)}</div>}
        </div>
        {problem ? <p role="alert" className="text-sm text-overdue">{problem}</p> : tip && <p className="text-sm text-due">{tip}</p>}
        <div>
          <p className="mb-2 text-xs text-ink-3">Preview for a member called Ali</p>
          <Bubble text={preview} lang={lang} />
        </div>
        {editable && (
          <div className="flex flex-wrap justify-end gap-2">
            {saved.custom && <Button disabled={busy} onClick={() => save(null)}>Back to standard wording</Button>}
            {dirty && <Button disabled={busy} onClick={forget}>Cancel</Button>}
            <Button variant="dark" disabled={busy || !dirty || !!problem} onClick={() => save(text)}>Save</Button>
          </div>
        )}
      </div>
    </Panel>
  );
}

/* ---------- schedule ---------- */

function Schedule() {
  const { groups, sub } = useSchedule();
  const [reminders, gym, summary] = groups.map((g) => g.map((i) => i.kind === "pick" ? (
    <Field key={i.label} label={i.label}>
      <select className={inputCls} value={i.value} disabled={i.disabled} onChange={(e) => i.set(e.target.value)}>{i.options.map((o) => <option key={o.value} value={o.value}>{o.text}</option>)}</select>
    </Field>
  ) : (
    <label key={i.label} className={cx("flex items-center gap-3 text-sm sm:col-span-2", i.quiet && "text-ink-3")}>
      <input type="checkbox" className="size-4 accent-[#18252b]" checked={i.checked} disabled={i.disabled} onChange={(e) => i.set(e.target.checked)} /> {i.label}
    </label>
  )));
  return (
    <Panel>
      <PanelHead title="Schedule" sub={sub} />
      <div className="grid gap-4 p-5 sm:grid-cols-2">
        {reminders}{gym}
        <div className="border-t border-line pt-4 sm:col-span-2" />
        {summary}
      </div>
    </Panel>
  );
}

function HowItWorks() {
  return (
    <Panel>
      <PanelHead title="How sending works" />
      <ol className="space-y-4 p-5">
        {HOW_IT_WORKS.map(([title, body], i) => (
          <li key={title} className="flex gap-3 text-sm"><span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-iron text-xs font-semibold text-white">{i + 1}</span><span><span className="font-medium">{title}</span><span className="block text-ink-2">{body}</span></span></li>
        ))}
      </ol>
      <p className="border-t border-line px-5 py-3 text-xs text-ink-3">Sending from Nafaro by itself comes later.</p>
    </Panel>
  );
}

function NotAgreed({ onMember }: { onMember: (id: string) => void }) {
  const { data, error, reload } = useApi<Reach>("/api/messages/reach");
  const [all, setAll] = useState(false);
  if (error && !data) return <Panel><LoadError message={error.message} retry={reload} /></Panel>;
  if (!data) return <Panel><Loading /></Panel>;
  const list = [...data.notAgreed.map((m) => ({ ...m, why: "" })), ...data.noPhone.map((m) => ({ ...m, phone: null, why: "No phone number" }))];
  const shown = all ? list : list.slice(0, 6);
  return (
    <Panel className="overflow-hidden">
      <PanelHead title="Who doesn't get messages" sub={`${data.agreed} ${data.agreed === 1 ? "member has" : "members have"} agreed to WhatsApp messages. Nobody else is ever messaged.`} />
      {list.length === 0 ? <Empty title="Everyone has agreed" /> : (
        <>
          <p className="px-5 pt-3 text-sm text-ink-2">Ask them at the desk, then turn on WhatsApp messages in their profile.</p>
          <ul className="divide-y divide-line">
            {shown.map((m) => <li key={m.id}><button className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left text-sm hover:bg-chalk" onClick={() => onMember(m.id)}><span className="truncate font-medium">{m.name}</span><span className="shrink-0 text-xs text-ink-3">{m.why || displayPhone(m.phone)}</span></button></li>)}
          </ul>
          {list.length > shown.length && <button className="w-full border-t border-line py-3 text-sm font-medium text-ink-2 hover:bg-chalk" onClick={() => setAll(true)}>Show all {list.length}</button>}
        </>
      )}
    </Panel>
  );
}

/* ---------- history ---------- */

function HistoryRow({ m }: { m: HistoryItem }) {
  const [open, setOpen] = useState(false), { can, busy, undo } = useUndo(m);
  const o = outcome(m);
  return (
    <li className="px-5 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <button className="flex min-w-0 flex-1 basis-[240px] items-center gap-2 text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
          <ChevronDown size={15} className={cx("shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
          <span className="min-w-0"><span className="block truncate font-medium">{m.memberName ?? "Owner"}</span><span className="block text-xs text-ink-3">{messageLabel(m.template)}{m.lang && <> · <bdi>{LANG_LABEL[m.lang]}</bdi></>} · {fmtDateTime(m.actedAt ?? m.createdAt)}</span></span>
        </button>
        <Pill tone={o.tone}>{o.text}</Pill>
        {can && <Button size="sm" variant="ghost" disabled={busy} onClick={undo}><Undo2 size={14} /> Undo</Button>}
      </div>
      {open && <div className="mt-3 space-y-2"><Bubble text={m.body} lang={m.lang} /><p className="text-xs text-ink-3">{displayPhone(m.phone)} · prepared by {m.createdBy}, {fmtDateTime(m.createdAt)}</p></div>}
    </li>
  );
}
function HistoryPart({ query, before, last, more }: { query: string; before: string; last: boolean; more: (id: string) => void }) {
  const { data, error, reload } = useApi<History>(historyPath(query, before), { keepPreviousData: false });
  if (error && !data) return <LoadError message={error.message} retry={reload} />;
  if (!data) return <Loading />;
  if (!data.items.length && !before) return <Empty title="No messages here" body={query ? "Try another filter." : "Messages you open or skip will be listed here."} />;
  return (
    <>
      <ul className="divide-y divide-line border-b border-line">{data.items.map((m) => <HistoryRow key={m.id} m={m} />)}</ul>
      {last && data.next && <button className="w-full py-3 text-sm font-medium text-ink-2 hover:bg-chalk" onClick={() => more(data.next!)}>Show older</button>}
    </>
  );
}
function MessageHistory() {
  const owner = useCan("admin");
  const { data: n } = useApi<Counts>("/api/messages/counts");
  const { status, setStatus, template, setTemplate, typed, setTyped, query, pages, more } = useHistoryFilter();
  return (
    <Panel className="overflow-hidden">
      <PanelHead title="History" sub={`${n ? `This month: ${n.openedMonth} opened, ${n.failedMonth} not on WhatsApp. ` : ""}Tap a message to read it.`} />
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
        <Tabs value={status} onChange={setStatus} items={HISTORY_FILTERS} />
        <select className={cx(inputCls, "sm:w-[200px]")} aria-label="Kind of message" value={template} onChange={(e) => setTemplate(e.target.value as AnyTemplate | "")}>
          <option value="">All kinds</option>
          {[...Object.keys(TEMPLATE_LABEL), ...(owner ? ["summary"] : [])].map((k) => <option key={k} value={k}>{messageLabel(k as AnyTemplate)}</option>)}
        </select>
        <span className="relative min-w-[180px] flex-1"><Search size={15} className="pointer-events-none absolute left-3 top-3 text-ink-3" /><input className={cx(inputCls, "pl-9")} value={typed} maxLength={80} onChange={(e) => setTyped(e.target.value)} placeholder="Name or phone" aria-label="Search messages" /></span>
      </div>
      {pages.map((before, i) => <HistoryPart key={query + before} query={query} before={before} last={i === pages.length - 1} more={more} />)}
    </Panel>
  );
}

/* ---------- the page ---------- */

export default function WhatsAppPage() {
  return usePhone() ? <WhatsAppPhone /> : <WhatsAppWide />;
}
function WhatsAppWide() {
  const [sending, setSending] = useState<string | null>(null);
  const [member, setMember] = useState<string | null>(null);
  const missing = useMissing();
  return (
    <>
      <PageHead title="WhatsApp" sub="Reminders and receipts, ready to send from your gym's own WhatsApp." />
      <div className="space-y-4">
        {missing.length > 0 && (
          <p className="flex gap-2 rounded-[12px] bg-due-soft px-4 py-3 text-sm text-due"><TriangleAlert size={16} className="mt-0.5 shrink-0" /><span>Add {missing.map((m) => m.text).join(" and ")}. <Link href="/app/settings" className="font-medium underline">Open Settings</Link></span></p>
        )}
        <SendNext />
        <ToSendList onOpen={setSending} onMember={setMember} />
        <div className="grid items-start gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="space-y-4"><WordingEditor /><NotAgreed onMember={setMember} /></div>
          <div className="space-y-4"><Schedule /><HowItWorks /></div>
        </div>
        <MessageHistory />
      </div>
      {sending && <SendFlow firstId={sending} onClose={() => setSending(null)} />}
      <MemberDrawer memberId={member} onClose={() => setMember(null)} />
    </>
  );
}
