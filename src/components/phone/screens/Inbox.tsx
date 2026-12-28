"use client";
import { AlertTriangle, Camera, Check, CheckCircle2, ChevronRight, Images, Info, ScanText, Undo2, X, ZoomIn } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Avatar, Button, cx, Field, inputCls, Modal, StatusBadge, Tabs } from "@/components/ui";
import { digitsOnly, displayPhone, fmtDate, fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { FLAG_TEXT, INBOX_METHODS, looksClean, type InboxFlag, type InboxItem } from "@/lib/inbox";
import { METHOD_LABEL } from "@/lib/types";
import { addReceipts, busyReading, endLine, readingLine, RejectModal, sureLine, usedLine, useInbox, useLeft, usePaste, useReceipt, useReceiptPicker, VIA, who, type InboxTab, type ReceiptCheck, type Said } from "../../receipts";
import { useCanDo } from "../../session";
import { AppHeader, BarButton, Group, Nothing, Row, Waiting } from "../kit";
import { MemberPick } from "../MemberPick";
import { MethodPick } from "../MethodPick";
import { PictureViewer } from "../PictureViewer";
import { Foot, PushedScreen } from "../sheet";

const worst = (flags: InboxFlag[]) => flags.find((f) => FLAG_TEXT[f].tone === "stop") ?? flags.find((f) => FLAG_TEXT[f].tone === "bad") ?? flags[0];

/** In one line: matched, what is wrong, or how it ended. */
function Mark({ item: i }: { item: InboxItem }) {
  const f = worst(i.flags), warn = f && FLAG_TEXT[f].tone === "warn";
  const [Icon, tone, text] = i.status !== "pending" ? (endLine(i).good ? [CheckCircle2, "text-paid", "Confirmed"] as const : [X, "text-overdue", i.status === "rejected" ? "Rejected" : "Reversed"] as const)
    : busyReading(i) ? [ScanText, "text-ink-3", "Reading the picture"] as const
    : looksClean(i) ? [CheckCircle2, "text-paid", "Matched"] as const
    : f ? [AlertTriangle, warn ? "text-due" : "text-overdue", `${FLAG_TEXT[f].title}${i.flags.length > 1 ? `, and ${i.flags.length - 1} more` : ""}`] as const
    : [Info, "text-ink-3", "Have a look"] as const;
  return <span className={cx("mt-1 flex items-center gap-1.5 text-[14px] font-medium", tone)}><Icon size={15} strokeWidth={2.2} aria-hidden className="shrink-0" /><span className="min-w-0 truncate">{text}</span></span>;
}

const Line = ({ item: i, onClick }: { item: InboxItem; onClick: () => void }) => (
  <li>
    <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors active:bg-chalk">
      <Avatar name={who(i)} size={44} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2"><span className="truncate text-[16px] font-semibold">{who(i)}</span><span className="shrink-0 text-[13px] text-ink-3">{timeAgo(i.receivedAt)}</span></span>
        <span className="block truncate text-[15px] text-ink-2">{i.amount !== null ? <span className="font-medium text-ink">{pkr(i.amount)}</span> : busyReading(i) ? "Reading…" : "Amount not read"}{i.method && ` · ${METHOD_LABEL[i.method]}`}</span>
        <Mark item={i} />
      </span>
      <ChevronRight size={18} aria-hidden className="-mr-1 shrink-0 text-line-strong" />
    </button>
  </li>
);

export function InboxPhone() {
  const canAdd = useCanDo("inbox"), left = useLeft();
  const { tab, switchTab, list: all, data, error, reload, pending, more, showOlder } = useInbox();
  const [openId, setOpenId] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [answered, setAnswered] = useState<string[]>([]); // off the list at once, before the server's new list arrives
  const [worked, setWorked] = useState(false);
  useEffect(() => { setAnswered((a) => (a.some((id) => !all.some((i) => i.id === id)) ? a.filter((id) => all.some((i) => i.id === id)) : a)); }, [all]);
  const list = tab === "pending" ? all.filter((i) => !answered.includes(i.id)) : all;
  const item = list.find((i) => i.id === openId);
  const at = item ? list.indexOf(item) : -1;
  const show = (v: InboxTab) => { switchTab(v); setAnswered([]); setWorked(false); setSaid(null); };
  const add = async (files: File[]) => { const last = await addReceipts(files); if (last) { show("pending"); if (files.length === 1) setOpenId(last); } };
  const pick = useReceiptPicker((f) => void add(f));
  usePaste(canAdd, (f) => void add(f));

  /** After an answer: straight to the next one, from where they were in the list. */
  const done = (i: InboxItem, words: Said) => {
    setSaid(words);
    if (tab !== "pending") return setOpenId(null);
    const rest = list.filter((x) => x.id !== i.id);
    setAnswered((a) => [...a, i.id]); setWorked(true);
    setOpenId((rest[at] ?? rest[0])?.id ?? null);
  };
  const open = (id: string) => { setSaid(null); setOpenId(id); };
  const next = list.length > 1 ? list[(at + 1) % list.length] : null;

  return (
    <div data-testid="inbox" onKeyDown={(e) => { if (e.key === "Escape" && document.querySelectorAll("[data-sheet]").length === 1) setOpenId(null); }}>
      <AppHeader title="Receipts" sub={canAdd ? "Members send them from their payment link. Got one on WhatsApp? Save the picture, then add it here." : "Members send them from their payment link, read and matched for you."}>
        {canAdd && (
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            {pick.inputs}
            {([["From photos", Images, pick.photos], ["Take a photo", Camera, pick.camera]] as const).map(([label, Icon, go]) => (
              <button key={label} type="button" disabled={left > 0} onClick={go} className="flex h-12 items-center justify-center gap-2 rounded-[14px] bg-white/10 px-2 text-[15px] font-medium text-white transition-colors active:bg-white/20 disabled:opacity-45"><Icon size={19} aria-hidden className="shrink-0 text-marigold" /> {label}</button>
            ))}
          </div>
        )}
      </AppHeader>
      {left > 0 && <p role="status" className="mb-4 flex items-center gap-3 rounded-[18px] bg-paper px-4 py-3.5 text-[15px] font-medium"><span aria-hidden className="wait size-2.5 rounded-full !bg-marigold" /> Adding {left} {left === 1 ? "picture" : "pictures"}…</p>}
      {said && !openId && <Words said={said} />}
      <div className="mb-4"><Tabs value={tab} onChange={show} items={[{ value: "pending", label: `To check (${pending})` }, { value: "done", label: "Done" }]} /></div>

      {!data ? (error ? <Nothing title="The inbox couldn't be loaded" body={error.message} action={<Button onClick={() => void reload()}>Try again</Button>} /> : <Waiting />)
        : list.length === 0 ? (
          <Nothing title={tab === "done" ? "Nothing here yet" : worked ? "All checked" : "No screenshots waiting"}
            body={tab === "done" ? "Confirmed and rejected screenshots are kept here." : worked ? "Every receipt has an answer. New ones show up here by themselves." : "Each fee reminder has a link where the member uploads their receipt. It shows up here, read and matched."}
            action={tab === "pending" && <Link href="/app/renewals" className="inline-flex h-12 items-center rounded-[12px] border border-line-strong px-5 text-[16px] font-medium active:bg-chalk">See who to remind</Link>} />
        ) : (
          <>
            <ul className="divide-y divide-line overflow-hidden rounded-[18px] bg-paper" aria-label="Screenshots">{list.map((i) => <Line key={i.id} item={i} onClick={() => open(i.id)} />)}</ul>
            {more && <Button className="mt-4 w-full" onClick={showOlder}>Show older</Button>}
          </>
        )}

      {openId && (
        <PushedScreen onClose={() => setOpenId(null)} title={item ? <Head item={item} waiting={tab === "pending" ? list.length : 0} /> : "Receipt"}
          action={item && next && tab === "pending" && <BarButton label="Next receipt" onClick={() => open(next.id)}><ChevronRight size={26} /></BarButton>}>
          {item ? <Checking key={item.id} item={item} said={said} reload={reload} onDone={(words) => done(item, words)} />
            : <div className="p-4 pt-6"><Nothing title="Someone else answered this one" body="You can see how it ended under Done." action={<Button variant="primary" onClick={() => (list[0] ? open(list[0].id) : setOpenId(null))}>{list[0] ? "Next receipt" : "Back to the list"}</Button>} /></div>}
        </PushedScreen>
      )}
    </div>
  );
}

const Head = ({ item, waiting }: { item: InboxItem; waiting: number }) => (
  <div className="min-w-0 py-1">
    <p className="truncate leading-tight">{who(item)}</p>
    <p className="truncate text-[13px] font-normal text-white/65">{timeAgo(item.receivedAt)}{waiting > 1 && ` · ${waiting} to check`}</p>
  </div>
);
/** What the last answer did, on the screen that comes after it. */
const Words = ({ said, dark }: { said: Said; dark?: boolean }) => (
  <div role="status" className={cx("mb-4 flex gap-3 rounded-[14px] p-3.5 text-[15px] leading-snug", dark ? "bg-white/10" : "bg-paid-soft text-paid")}>
    <Check size={19} strokeWidth={2.6} aria-hidden className={cx("shrink-0", dark && "text-[#4cc38a]")} />
    <p><span className="font-semibold">{said.title}</span>{said.body && <span className="block">{said.body}</span>}</p>
  </div>
);

/* ---------- one receipt ---------- */
function Checking({ item, said, reload, onDone }: { item: InboxItem; said: Said | null; reload: () => Promise<unknown>; onDone: (said: Said) => void }) {
  const c = useReceipt(item, { reload, onDone });
  const [now, setNow] = useState<"look" | "pick" | "reject" | null>(null);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { const s = top.current?.closest("[data-sheet]"); if (s) s.scrollTop = 0; }, []); // the next one starts at its picture
  useEffect(() => { if (c.late) top.current?.querySelector("[aria-label=Warnings]")?.scrollIntoView?.({ behavior: "smooth", block: "center" }); }, [c.late]); // something new to read before trying again
  const { m, n, flags, stop, pending, plan, short, missing } = c;
  const values = [n ? pkr(n) : null, c.method && METHOD_LABEL[c.method], c.txnId && `ID ${c.txnId}`].filter(Boolean).join(" · ");
  const end = endLine(item);

  return (
    <div ref={top} className="screen-in">
      <div className="bg-iron px-4 pb-9 pt-1 text-white">
        {said && <Words said={said} dark />}
        <Photo key={item.fileId} item={item} onOpen={() => setNow("look")} />
        <p className="mt-3 text-[14px] leading-snug text-white/65">{VIA[item.via]} · {item.via === "desk" ? item.fromName : [item.fromName, item.fromPhone && displayPhone(item.fromPhone)].filter(Boolean).join(" · ")} · {fmtDateTime(item.receivedAt)}</p>
        {item.note && <p className="mt-1.5 text-[15px] leading-snug">Note: {item.note}</p>}
      </div>

      <div className="-mt-5 rounded-t-[20px] bg-chalk px-4 pb-1 pt-5">
        {!pending && <Ended item={item} end={end} c={c} />}
        {pending && flags.length > 0 && <Warnings flags={flags} usedFor={item.usedFor} />}
        <Group title="Payment details" action={sureLine(item) && <span className="text-[14px] text-ink-3">{sureLine(item)}</span>}>
          {pending && c.canDesk ? <Values item={item} c={c} /> : <Facts item={item} />}
        </Group>
        <Member item={item} c={c} onPick={() => setNow("pick")} />

        {pending && c.canDesk && (
          <>
            {m && plan && !stop && <p className={cx("mb-4 rounded-[14px] px-4 py-3.5 text-[15px] leading-snug", plan.cycles ? "bg-paid-soft text-paid" : "bg-due-soft text-due")}>{c.effect}</p>}
            {short && c.canAccept && !stop && (
              <div className="mb-4 rounded-[18px] bg-paper px-4 py-1.5">
                <label className="flex min-h-12 items-center gap-3 text-[16px]"><input type="checkbox" className="size-5 shrink-0 accent-iron" checked={c.accept} onChange={(e) => c.setAccept(e.target.checked)} /> <span>Accept {pkr(n)} as the full fee</span></label>
                {c.accept && <input aria-label="Reason for accepting less" className={cx(inputCls, "mb-2.5 mt-1")} value={c.why} maxLength={200} enterKeyHint="done" onChange={(e) => c.setWhy(e.target.value)} placeholder="Reason, for the record" />}
              </div>
            )}
            <p className="mb-5 flex gap-2.5 px-1 text-[15px] leading-snug text-ink-2"><Info size={19} aria-hidden className="mt-px shrink-0" /> Check the money has arrived in your account before confirming: a screenshot can be faked.</p>
          </>
        )}
        {pending && !c.canDesk && <p className="mb-5 px-1 text-[15px] text-ink-3">You can look at this but not confirm it.</p>}
      </div>

      {pending && c.canDesk && (
        <Foot note={
          stop ? <span className="text-overdue">You can&apos;t confirm this: the transaction ID was already used.</span>
          : missing ? <span className="text-ink-2">{missing}</span>
          : (
            <span className="flex items-center justify-between gap-3">
              <span className={cx("min-w-0 font-medium", c.until ? "text-paid" : "text-due")}>{c.until ? `Paid until ${c.until}` : plan && `${pkr(plan.short)} is still due`}</span>
              {flags.length > 0 && <span className="flex shrink-0 items-center gap-1.5 text-due"><AlertTriangle size={16} aria-hidden /> {flags.length} {flags.length === 1 ? "warning" : "warnings"}</span>}
            </span>
          )}>
          <Button variant="danger" size="lg" className="!flex-none app:px-4" disabled={c.busy} onClick={() => setNow("reject")}>Reject</Button>
          <Button variant="primary" size="lg" className="min-w-0 !flex-1 app:px-3" disabled={c.busy || stop || !!missing} onClick={c.confirm}>{c.busy ? "Recording…" : n ? `Confirm ${pkr(n)}` : "Confirm"}</Button>
        </Foot>
      )}

      {now === "look" && <PictureViewer src={`/api/files/${item.fileId}`} alt="Receipt picture, large" onClose={() => setNow(null)} caption={values && <span className="line-clamp-3 break-words">{values}</span>} />}
      {now === "reject" && <RejectModal check={c} onClose={() => setNow(null)} />}
      <Modal open={now === "pick"} onClose={() => setNow(null)} title="Who is this payment for?">
        <MemberPick onPick={async (x) => { if (await c.pickMember(x.id)) setNow(null); }} />
      </Modal>
    </div>
  );
}

function Photo({ item, onOpen }: { item: InboxItem; onOpen: () => void }) {
  const [state, setState] = useState<"loading" | "ok" | "broken">("loading");
  if (!item.fileId || state === "broken") return (
    <div className="flex min-h-[180px] flex-col items-center justify-center gap-3 rounded-[16px] bg-white/8 p-6 text-center text-[15px] text-white/75">
      {item.fileId ? "The picture couldn't be loaded." : "There is no picture."}
      {item.fileId && <Button size="sm" className="!border-transparent" onClick={() => setState("loading")}>Try again</Button>}
    </div>
  );
  return (
    <button type="button" onClick={onOpen} aria-label="Open the receipt picture" className={cx("relative block w-full overflow-hidden rounded-[16px] bg-white/8", state === "loading" && "min-h-[300px]")}>
      {/* eslint-disable-next-line @next/next/no-img-element -- private picture, must not pass through the image optimiser */}
      <img src={`/api/files/${item.fileId}`} alt={`Receipt picture from ${who(item)}`} className="mx-auto max-h-[48dvh] w-full object-contain" onLoad={() => setState("ok")} onError={() => setState("broken")} />
      <span className="absolute bottom-2.5 right-2.5 inline-flex h-9 items-center gap-1.5 rounded-full bg-iron/85 px-3.5 text-[14px] font-medium text-white"><ZoomIn size={16} aria-hidden /> Zoom</span>
    </button>
  );
}

function Warnings({ flags, usedFor }: { flags: InboxFlag[]; usedFor: string | null }) {
  return (
    <ul className="mb-5 space-y-2.5" aria-label="Warnings">
      {flags.map((f) => (
        <li key={f} className={cx("flex gap-3 rounded-[16px] p-4 leading-snug", FLAG_TEXT[f].tone === "warn" ? "bg-due-soft text-due" : "bg-overdue-soft text-overdue")}>
          <AlertTriangle size={21} aria-hidden className="mt-px shrink-0" />
          <div className="min-w-0"><p className="text-[16px] font-semibold">{FLAG_TEXT[f].title}</p><p className="mt-0.5 break-words text-[15px]">{FLAG_TEXT[f].body}{usedLine(f, usedFor)}</p></div>
        </li>
      ))}
    </ul>
  );
}

/** What was read, ready to correct. Each box saves when it is left. */
function Values({ item, c }: { item: InboxItem; c: ReceiptCheck }) {
  const enter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") e.currentTarget.blur(); };
  return (
    <div className="space-y-4 p-4">
      <p role="status" className="text-[15px] leading-snug text-ink-2">{readingLine(item)}</p>
      <Field label="Amount (PKR)">
        <input className={cx(inputCls, "num app:h-14 app:text-[24px] app:font-semibold")} inputMode="numeric" autoComplete="off" enterKeyHint="done" value={c.amount} onKeyDown={enter} onChange={(e) => c.type({ amount: digitsOnly(e.target.value).slice(0, 8) })} onBlur={c.leave.amount} />
      </Field>
      <MethodPick value={c.method} onChange={c.pickMethod} options={INBOX_METHODS} />
      <Field label="Transaction ID">
        <input className={inputCls} value={c.txnId} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="done" onKeyDown={enter} onChange={(e) => c.type({ txnId: e.target.value.slice(0, 60) })} onBlur={c.leave.txnId} />
      </Field>
      <Field label="Paid on">
        <input className={cx(inputCls, "min-w-0 appearance-none")} type="datetime-local" value={c.paid} max={`${c.today}T23:59`} onChange={(e) => c.type({ paid: e.target.value })} onBlur={c.leave.paid} />
      </Field>
      <People item={item} />
    </div>
  );
}
function People({ item }: { item: InboxItem }) {
  if (!item.senderName && !item.toAccount) return null;
  return (
    <dl className="space-y-1 text-[15px] leading-snug">
      {item.senderName && <div><dt className="inline text-ink-3">From: </dt><dd className="inline break-words">{item.senderName}</dd></div>}
      {item.toAccount && <div><dt className="inline text-ink-3">Paid to: </dt><dd className="inline break-words">{item.toAccount}</dd></div>}
    </dl>
  );
}
const Facts = ({ item }: { item: InboxItem }) => (
  <div className="space-y-3 p-4">
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[16px] leading-snug [&_dt]:text-[14px] [&_dt]:text-ink-3">
      <div><dt>Amount</dt><dd className="font-semibold">{item.amount === null ? "Not read" : pkr(item.amount)}</dd></div>
      <div><dt>Paid by</dt><dd>{item.method ? METHOD_LABEL[item.method] : "Not read"}</dd></div>
      <div><dt>Transaction ID</dt><dd className="break-all font-medium">{item.txnId ?? "Not read"}</dd></div>
      <div><dt>Paid on</dt><dd>{item.paidOn ? fmtDateTime(item.paidOn) : "Not read"}</dd></div>
    </dl>
    <People item={item} />
  </div>
);

function Member({ item, c, onPick }: { item: InboxItem; c: ReceiptCheck; onPick: () => void }) {
  const { m, pending, canDesk } = c;
  return (
    <Group title="Member" action={pending && canDesk && (m || item.suggestions.length > 0) && <button type="button" className="-my-2 flex h-11 items-center px-1 text-[15px] font-medium text-ink-2 underline underline-offset-4" onClick={onPick}>{m ? "Pick someone else" : "Search members"}</button>}>
      {m ? (
        <div className="p-4">
          <div className="flex items-center gap-3">
            <Avatar name={m.name} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold">{m.name}</p>
              <p className="text-[14px] leading-snug text-ink-3">{m.planName} · {m.due ? `${pkr(m.due)} due ${fmtDate(m.dueDate)}` : `paid until ${fmtDate(m.dueDate)}`}</p>
            </div>
            <StatusBadge status={m.status} />
          </div>
          {pending && item.matchReason && <p className="mt-3 text-[14px] leading-snug text-ink-3">Why: {item.matchReason}</p>}
        </div>
      ) : item.suggestions.length && canDesk ? (
        <ul className="divide-y divide-line" aria-label="It could be">
          {item.suggestions.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={s.name} size={40} />
              <span className="min-w-0 flex-1"><span className="block truncate text-[16px] font-medium">{s.name}</span><span className="block text-[14px] leading-snug text-ink-3">{s.reason} · {pkr(s.due)} due</span></span>
              <Button size="sm" className="app:h-11" onClick={() => void c.pickMember(s.id)}>Choose</Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="p-4 text-[15px] leading-snug text-ink-3">
          <p>{busyReading(item) ? "We look for the member once the picture is read." : canDesk ? "Nobody matched. Search for the member to confirm." : "Nobody matched yet."}</p>
          {pending && canDesk && <Button variant="dark" className="mt-3 w-full" onClick={onPick}>Search members</Button>}
        </div>
      )}
    </Group>
  );
}

/** How an answered one ended, with the way back where there is one. */
const Ended = ({ item, end, c }: { item: InboxItem; end: ReturnType<typeof endLine>; c: ReceiptCheck }) => (
  <Group>
    <Row lead={end.good ? <CheckCircle2 size={24} className="shrink-0 text-paid" aria-hidden /> : <X size={24} className="shrink-0 text-overdue" aria-hidden />}
      title={<span className={cx("block whitespace-normal", end.good ? "text-paid" : "text-overdue")}>{end.text}</span>} sub={item.resolvedAt && fmtDateTime(item.resolvedAt)} />
    {c.canReopen && <div className="p-4"><Button className="w-full" disabled={c.busy} onClick={c.reopen}><Undo2 size={18} aria-hidden /> Put back in the inbox</Button></div>}
  </Group>
);
