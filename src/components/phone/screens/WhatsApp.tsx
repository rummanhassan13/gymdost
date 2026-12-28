"use client";
import { Check, CircleSlash, Clock, Ellipsis, History as HistoryIcon, Info, MessageSquareText, PhoneOff, Send, SkipForward, Undo2, UserRound, UserRoundX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MemberDrawer } from "@/components/gym";
import { Bubble, SendFlow } from "@/components/messages";
import { useCan, useCanWrite } from "@/components/session";
import { Avatar, Button, cx, inputCls, Tabs } from "@/components/ui";
import { HISTORY_FILTERS, historyPath, HOW_IT_WORKS, outcome, useHistoryFilter, useMissing, useSchedule, useSkip, useUndo, useWording } from "@/components/whatsapp";
import { useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, num, timeAgo } from "@/lib/format";
import { messageLabel, type AnyTemplate, type Counts, type History, type HistoryItem, type Reach, type SendItem, type ToSend } from "@/lib/messages";
import { LANG_LABEL, TEMPLATE_LABEL, TEMPLATE_VARS } from "@/lib/templates";
import type { Lang, TemplateKey } from "@/lib/types";
import { FootSheet, Note, Part, PickRow } from "../form";
import { AppHeader, Chips, Group, IconTile, Nothing, Row, SearchBar, Waiting } from "../kit";
import { usePart } from "../use-part";
import { SchedulePart } from "./Schedule";

const TryAgain = ({ message, retry }: { message: string; retry: () => void }) => <Nothing title="This couldn't be loaded" body={message} action={<Button variant="dark" onClick={() => retry()}>Try again</Button>} />;
const Unsaved = () => <span className="flex items-center gap-1.5 text-ink-2"><span aria-hidden className="size-2 rounded-full bg-marigold" />Not saved yet</span>;
const moreCls = "flex min-h-[52px] w-full items-center justify-center text-[15px] font-medium text-ink-2 active:bg-chalk";

/* ---------- to send ---------- */

/** One waiting message. Tapping it opens the sending screen on that person; the dots hold the rest. */
function Waits({ i, onOpen, onMore }: { i: SendItem; onOpen: () => void; onMore: () => void }) {
  const canWrite = useCanWrite();
  const name = i.memberName ?? "Your evening summary", send = canWrite && !i.takenBy;
  return (
    <div className="flex items-stretch">
      <button type="button" aria-label={send ? `Send to ${i.memberName ?? "my phone"}` : `See the message for ${i.memberName ?? "the owner"}`} onClick={send ? onOpen : onMore} className="flex min-h-[72px] min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left active:bg-chalk">
        <Avatar name={i.memberName ?? "Owner"} size={42} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-medium leading-snug"><bdi>{name}</bdi></span>
          <span className="mt-0.5 block text-[14px] leading-snug text-ink-3">
            {i.memberName ? <>{messageLabel(i.template)} · <bdi>{LANG_LABEL[i.lang]}</bdi></> : `Only you can see this. It goes to ${displayPhone(i.phone)}.`}
            {i.memberName && <span className="block">{i.automatic ? "Ready" : `Added by ${i.createdBy}`} {timeAgo(i.createdAt)}</span>}
          </span>
          {i.takenBy && <span className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-frozen"><Clock size={14} aria-hidden className="shrink-0" />{i.takenBy} is sending this</span>}
          {i.badNumber && <span className="mt-1 flex items-center gap-1.5 text-[14px] font-medium text-due"><PhoneOff size={14} aria-hidden className="shrink-0" />Wasn&apos;t on WhatsApp last time</span>}
        </span>
      </button>
      <button type="button" aria-label={`More for ${i.memberName ?? "the summary"}`} onClick={onMore} className="flex w-13 shrink-0 items-center justify-center text-ink-3 active:bg-chalk"><Ellipsis size={20} aria-hidden /></button>
    </div>
  );
}

function ToSendList({ onOpen, onMember }: { onOpen: (id: string) => void; onMember: (id: string) => void }) {
  const { data, error, reload } = useApi<ToSend>("/api/messages?view=todo", { refreshInterval: 60_000 });
  const canWrite = useCanWrite(), { busy, skip } = useSkip("in the history");
  const [all, setAll] = useState(false);
  const [more, setMore] = useState<SendItem | null>(null);
  if (error && !data) return <div className="mb-5"><TryAgain message={error.message} retry={reload} /></div>;
  if (!data) return <div className="mb-5"><Waiting rows={4} /></div>;
  const shown = all ? data.items : data.items.slice(0, 8);
  const row = (i: SendItem) => <Waits key={i.id} i={i} onOpen={() => onOpen(i.id)} onMore={() => setMore(i)} />;
  return (
    <>
      {data.summary && <Group>{row(data.summary)}</Group>}
      {data.items.length === 0 ? <div className="mb-5"><Nothing title="Everything is sent" body="Receipts appear here when you record a payment. Reminders appear once a day." /></div> : (
        <Group title="To send">
          {shown.map(row)}
          {data.items.length > shown.length && <button type="button" className={moreCls} onClick={() => setAll(true)}>Show all {num(data.items.length)}</button>}
        </Group>
      )}
      {data.items.length > 0 && <p className="-mt-2 mb-6 px-1 text-[14px] leading-snug text-ink-3">{canWrite && "Tap a name to send only that one. "}Receipts come first, then the longest overdue. The text always uses the latest fee and date.</p>}
      {more && (
        <FootSheet title={more.memberName ?? "Your evening summary"} onClose={() => setMore(null)}>
          <Bubble text={more.body} lang={more.lang} />
          <p className="mt-2 text-[14px] text-ink-3">{displayPhone(more.phone)} · {messageLabel(more.template)}</p>
          <div className="mt-4 overflow-hidden rounded-[18px] bg-chalk [&>*+*]:border-t [&>*+*]:border-line [&>button]:active:bg-line/60">
            {more.memberId && <Row lead={<UserRound size={20} aria-hidden />} title="Open their page" onClick={() => { setMore(null); onMember(more.memberId!); }} />}
            {canWrite && !more.takenBy && <Row lead={<SkipForward size={20} aria-hidden />} title={more.memberId ? "Skip this message" : "Not needed today"} chevron={false} disabled={busy === more.id} onClick={async () => { await skip(more); setMore(null); }} />}
          </div>
        </FootSheet>
      )}
    </>
  );
}

/* ---------- wording ---------- */

function WordingPart({ w, onClose }: { w: ReturnType<typeof useWording>; onClose: () => void }) {
  const { data, error, reload, owner, editable, busy, box, key, setKey, lang, setLang, saved, text, type, insert, save, forget, unsaved, dirty, problem, tip, preview } = w;
  const mark = (on: boolean) => on && <span role="img" aria-label="Not saved yet" className="ml-1.5 inline-block size-2 rounded-full bg-marigold align-middle" />;
  const foot = editable && dirty ? (
    <div className="flex gap-2"><Button className="flex-1" disabled={busy} onClick={forget}>Cancel</Button><Button variant="dark" className="flex-[2]" disabled={busy || !!problem} onClick={() => save(text)}>{busy ? "Saving…" : "Save"}</Button></div>
  ) : undefined;
  return (
    <Part title="What messages say" onClose={onClose} foot={foot}>
      <p className="mb-4 px-1 text-[15px] leading-snug text-ink-2">Each member gets the message in their own language.{!owner && " Only the owner can change the wording."}</p>
      {error && !data ? <TryAgain message={error.message} retry={reload} /> : !saved ? <Waiting rows={3} /> : (
        <>
          <Chips label="Message" value={key} onChange={setKey} items={(Object.keys(TEMPLATE_LABEL) as TemplateKey[]).map((k) => ({ value: k, label: <>{TEMPLATE_LABEL[k]}{mark(unsaved(k))}</> }))} />
          <Tabs value={lang} onChange={setLang} items={(Object.keys(LANG_LABEL) as Lang[]).map((l) => ({ value: l, label: <><bdi>{LANG_LABEL[l]}</bdi>{mark(unsaved(key, l))}</> }))} />
          <label className="mt-4 block">
            <span className="mb-2 flex items-baseline justify-between px-1"><span className="text-[17px] font-bold font-display">Text</span><span className="text-[14px] text-ink-3">{saved.custom ? "Your wording" : "Standard wording"}</span></span>
            <textarea ref={box} className={cx(inputCls, "!h-48 !rounded-[18px] !px-4 py-3 leading-relaxed", lang === "ur" && "urdu !h-72 text-right")} dir={lang === "ur" ? "rtl" : "ltr"} value={text} readOnly={!editable} maxLength={1000} onChange={(e) => type(e.target.value)} />
          </label>
          {problem ? <p role="alert" className="mt-2 px-1 text-[15px] text-overdue">{problem}</p> : tip && <p className="mt-2 px-1 text-[15px] text-due">{tip}</p>}
          {editable && (
            <>
              <p className="mb-2 mt-3 px-1 text-[14px] leading-snug text-ink-3">Words in {"{curly brackets}"} are filled in for each member. Tap one to add it.</p>
              <div className="flex flex-wrap gap-2">{TEMPLATE_VARS[key].map((v) => <button key={v} type="button" className="h-11 rounded-full bg-paper px-4 font-mono text-[14px] text-ink-2 active:bg-line" onMouseDown={(e) => e.preventDefault() /* the keyboard and the place in the text stay */} onClick={() => insert(v)}>{`{${v}}`}</button>)}</div>
            </>
          )}
          <h2 className="mb-2 mt-6 px-1 text-[17px] font-bold">Preview for a member called Ali</h2>
          <Bubble text={preview} lang={lang} />
          {editable && saved.custom && <Button className="mt-5 w-full" disabled={busy} onClick={() => save(null)}>Back to standard wording</Button>}
        </>
      )}
    </Part>
  );
}

/* ---------- history ---------- */

function Outcome({ m }: { m: HistoryItem }) {
  const o = outcome(m), Icon = o.tone === "ok" ? Check : o.tone === "bad" ? PhoneOff : CircleSlash;
  return <span className={cx("flex items-start gap-1.5 text-[14px] font-medium leading-snug", o.tone === "ok" ? "text-paid" : o.tone === "bad" ? "text-overdue" : "text-ink-2")}><Icon size={15} aria-hidden className="mt-px shrink-0" />{o.text}</span>;
}
function HistorySheet({ m, onClose }: { m: HistoryItem; onClose: () => void }) {
  const { can, busy, undo } = useUndo(m);
  return (
    <FootSheet title={m.memberName ?? "Owner"} onClose={onClose} foot={can && <Button className="w-full" disabled={busy} onClick={async () => { if (await undo()) onClose(); }}><Undo2 size={18} /> Undo, put it back on the list</Button>}>
      <div className="mb-3"><Outcome m={m} /></div>
      <Bubble text={m.body} lang={m.lang} />
      <p className="mt-3 text-[14px] leading-snug text-ink-3">{displayPhone(m.phone)} · prepared by {m.createdBy}, {fmtDateTime(m.createdAt)}</p>
    </FootSheet>
  );
}
function HistoryPage({ query, before, last, more, onRead }: { query: string; before: string; last: boolean; more: (id: string) => void; onRead: (m: HistoryItem) => void }) {
  const { data, error, reload } = useApi<History>(historyPath(query, before), { keepPreviousData: false });
  if (error && !data) return <TryAgain message={error.message} retry={reload} />;
  if (!data) return <Waiting />;
  if (!data.items.length && !before) return <Nothing title="No messages here" body={query ? "Try another filter." : "Messages you open or skip will be listed here."} />;
  return (
    <Group className="!mb-3">
      {data.items.map((m) => (
        <Row key={m.id} onClick={() => onRead(m)} title={<bdi>{m.memberName ?? "Owner"}</bdi>}
          sub={<><span className="block">{messageLabel(m.template)}{m.lang && <> · <bdi>{LANG_LABEL[m.lang]}</bdi></>} · {fmtDateTime(m.actedAt ?? m.createdAt)}</span><span className="mt-1 block"><Outcome m={m} /></span></>} />
      ))}
      {last && data.next && <button type="button" className={moreCls} onClick={() => more(data.next!)}>Show older</button>}
    </Group>
  );
}
function HistoryPart({ counts: n, onClose }: { counts?: Counts; onClose: () => void }) {
  const owner = useCan("admin");
  const { status, setStatus, template, setTemplate, typed, setTyped, query, pages, more } = useHistoryFilter();
  const [read, setRead] = useState<HistoryItem | null>(null);
  return (
    <Part title="History" onClose={onClose}>
      {n && <p className="mb-4 px-1 text-[15px] leading-snug text-ink-2">This month: {num(n.openedMonth)} opened, {num(n.failedMonth)} not on WhatsApp.</p>}
      <SearchBar value={typed} onChange={(v) => setTyped(v.slice(0, 80))} placeholder="Name or phone" label="Search messages" />
      <Chips label="What happened" value={status} onChange={setStatus} items={HISTORY_FILTERS} />
      <Group className="!mb-4">
        <PickRow label="Kind of message" value={template} shown={template ? messageLabel(template) : "All kinds"} onChange={(v) => setTemplate(v as AnyTemplate | "")}>
          <option value="">All kinds</option>
          {[...Object.keys(TEMPLATE_LABEL), ...(owner ? ["summary"] : [])].map((k) => <option key={k} value={k}>{messageLabel(k as AnyTemplate)}</option>)}
        </PickRow>
      </Group>
      {pages.map((before, i) => <HistoryPage key={query + before} query={query} before={before} last={i === pages.length - 1} more={more} onRead={setRead} />)}
      {read && <HistorySheet m={read} onClose={() => setRead(null)} />}
    </Part>
  );
}

/* ---------- who doesn't get messages, and how it works ---------- */

const leftOut = (d: Reach) => [...d.notAgreed.map((m) => ({ ...m, why: "" })), ...d.noPhone.map((m) => ({ ...m, phone: null, why: "No phone number" }))];
function ReachPart({ reach: { data, error, reload }, onMember, onClose }: { reach: { data?: Reach; error?: Error; reload: () => void }; onMember: (id: string) => void; onClose: () => void }) {
  const [many, setMany] = useState(50);
  const list = data ? leftOut(data) : [];
  return (
    <Part title="Who doesn't get messages" onClose={onClose}>
      {error && !data ? <TryAgain message={error.message} retry={reload} /> : !data ? <Waiting /> : (
        <>
          <p className="mb-4 px-1 text-[15px] leading-snug text-ink-2">{num(data.agreed)} {data.agreed === 1 ? "member has" : "members have"} agreed to WhatsApp messages. Nobody else is ever messaged.{list.length > 0 && " Ask the others at the desk, then turn on WhatsApp messages in their profile."}</p>
          {list.length === 0 ? <Nothing title="Everyone has agreed" /> : (
            <Group>
              {list.slice(0, many).map((m) => <Row key={m.id} lead={<Avatar name={m.name} size={40} />} title={<bdi>{m.name}</bdi>} sub={m.why || displayPhone(m.phone)} onClick={() => onMember(m.id)} />)}
              {list.length > many && <button type="button" className={moreCls} onClick={() => setMany(many + 100)}>Show more of {num(list.length)}</button>}
            </Group>
          )}
        </>
      )}
    </Part>
  );
}
function HowPart({ onClose }: { onClose: () => void }) {
  return (
    <Part title="How sending works" onClose={onClose}>
      <ol className="space-y-6 rounded-[18px] bg-paper p-5">
        {HOW_IT_WORKS.map(([title, body], i) => (
          <li key={title} className="flex gap-4"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-iron text-[15px] font-bold text-white">{i + 1}</span><span><span className="block text-[17px] font-semibold leading-snug">{title}</span><span className="mt-1 block text-[15px] leading-relaxed text-ink-2">{body}</span></span></li>
        ))}
      </ol>
      <p className="mt-4 px-1 text-[14px] text-ink-3">Sending from Nafaro by itself comes later.</p>
    </Part>
  );
}

/* ---------- the screen ---------- */

export function WhatsAppPhone() {
  const { part, open, close } = usePart();
  const { data: n, error, reload } = useApi<Counts>("/api/messages/counts", { refreshInterval: 60_000 });
  const reach = useApi<Reach>("/api/messages/reach"), wording = useWording(), schedule = useSchedule();
  const allowed = useCan("members"), canWrite = useCanWrite();
  const missing = useMissing();
  const [first, setFirst] = useState<string | undefined>();
  const [member, setMember] = useState<string | null>(null);
  const send = (id?: string) => { setFirst(id); open("sending"); };
  const waiting = n?.toSend ?? 0, out = reach.data ? leftOut(reach.data).length : 0;
  const changed = (Object.keys(TEMPLATE_LABEL) as TemplateKey[]).some((k) => wording.unsaved(k));
  return (
    <>
      <AppHeader title="WhatsApp" sub={error && !n ? <>{error.message} <button type="button" className="min-h-11 font-medium text-white underline" onClick={() => reload()}>Try again</button></> : undefined}>
        <div className="mt-4 rounded-[18px] bg-iron-2 p-4">
          <div className="flex items-end gap-3">
            <span className="num font-display text-[52px] font-extrabold leading-[.86] tracking-[-0.03em]">{n ? num(waiting) : "–"}</span>
            <span className="min-w-0 text-[15px] leading-snug"><span className="block font-semibold">{!n ? "Checking for messages…" : waiting === 0 ? "No messages waiting" : waiting === 1 ? "message to send" : "messages to send"}</span>{n && <span className="block text-white/65">{num(n.openedToday)} opened in WhatsApp today</span>}</span>
          </div>
          {waiting > 0 && allowed && canWrite && <Button variant="primary" size="lg" className="mt-4 w-full" onClick={() => send()}><Send size={20} aria-hidden /> Start sending</Button>}
        </div>
      </AppHeader>
      {missing.length > 0 && <Note action={<Link href={`/app/settings?open=${missing[0].part}`}>Open Settings</Link>}>Add {missing.map((m) => m.text).join(" and ")}.</Note>}
      <ToSendList onOpen={send} onMember={setMember} />
      <Group title="Messages">
        <Row lead={<IconTile><HistoryIcon size={20} /></IconTile>} title="History" sub={n ? `${num(n.openedMonth)} opened this month` : "What was sent and skipped"} onClick={() => open("history")} />
        <Row lead={<IconTile><MessageSquareText size={20} /></IconTile>} title="What messages say" sub={changed ? <Unsaved /> : "The wording, in three languages"} onClick={() => open("wording")} />
        <Row lead={<IconTile><Clock size={20} /></IconTile>} title="Schedule" sub={schedule.summary} onClick={() => open("schedule")} />
        <Row lead={<IconTile><UserRoundX size={20} /></IconTile>} title="Who doesn't get messages" sub={!reach.data ? "Members who haven't agreed" : out ? `${num(out)} ${out === 1 ? "member" : "members"}` : "Everyone has agreed"} onClick={() => open("reach")} />
        <Row lead={<IconTile><Info size={20} /></IconTile>} title="How sending works" onClick={() => open("how")} />
      </Group>

      {part === "history" && <HistoryPart counts={n} onClose={close} />}
      {part === "wording" && <WordingPart w={wording} onClose={close} />}
      {part === "schedule" && <SchedulePart title="Schedule" onClose={close} />}
      {part === "reach" && <ReachPart reach={reach} onMember={setMember} onClose={close} />}
      {part === "how" && <HowPart onClose={close} />}
      {part === "sending" && allowed && canWrite && <SendFlow firstId={first} onClose={close} />}
      <MemberDrawer memberId={member} onClose={() => setMember(null)} />
    </>
  );
}
