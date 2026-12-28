"use client";
import { Check, CircleAlert, CircleCheck, Clock, FileText } from "lucide-react";
import Link from "next/link";
import { CancelModal, estimateNotes, headline, invoiceLabel, PayModal, useBilling } from "@/components/billing";
import { Button, cx } from "@/components/ui";
import { SUB_LABEL, type Invoice } from "@/lib/billing-types";
import { addDays } from "@/lib/dates";
import { fmtDate, fmtLongDate, num, pkr } from "@/lib/format";
import { PLAN_LABEL, PLANS, PRICE_TEXT } from "@/lib/pricing";
import { Note } from "../form";
import { AppHeader, Group, IconTile, Nothing, Row, Waiting } from "../kit";

const toneCls = { ok: "text-paid", warn: "text-due", bad: "text-overdue", info: "text-frozen", neutral: "text-ink-3" } as const;
const month = (i: Invoice) => `${fmtDate(i.periodStart)} to ${fmtLongDate(addDays(i.periodEnd, -1))}`;
function Label({ i, today }: { i: Invoice; today: string }) {
  const { tone, text } = invoiceLabel(i, today), Icon = tone === "ok" ? CircleCheck : tone === "info" || tone === "warn" ? Clock : CircleAlert;
  return <span className={cx("inline-flex items-center gap-1.5 text-[14px] font-medium", toneCls[tone])}><Icon size={15} aria-hidden className="shrink-0" />{text}{i.testMoney && " · Test money"}</span>;
}

/** What Nafaro costs this gym: what is owed first, then what comes next, then everything else. Cancelling stands apart at the end. */
export function BillingPhone() {
  const { v, error, reload, owner, today, paying, setPaying, cancel, setCancel, busy, restart, payOnline } = useBilling();
  if (!v) return <><AppHeader title="Billing" sub="What you pay Nafaro." />{error ? <Nothing title="Billing couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : <Waiting />}</>;
  const h = headline(v, today), notes = estimateNotes(v), mine = owner && !v.pausedReason;
  const back = mine && (v.status === "cancelled" || v.cancelAtPeriodEnd), leave = mine && v.status !== "cancelled" && !v.cancelAtPeriodEnd;
  const owed = v.invoices.filter((i) => i.status === "open"), rest = v.invoices.filter((i) => i.status !== "open");
  return (
    <>
      <AppHeader title="Billing">
        <div className="mt-4 rounded-[18px] bg-iron-2 p-4">
          <p className="flex flex-wrap items-center gap-x-2 text-[14px] font-medium text-white/75"><span aria-hidden className={cx("size-2 rounded-full", v.status === "active" ? "bg-[#4cc38a]" : v.status === "suspended" || v.status === "past_due" ? "bg-[#f0826e]" : "bg-marigold")} />{SUB_LABEL[v.status]}</p>
          <h2 className="mt-1.5 text-[22px] font-bold leading-tight">{h.title}</h2>
          {h.body && <p className="mt-1.5 text-[15px] leading-snug text-white/75">{h.body}</p>}
          {back && <Button variant="primary" size="lg" className="mt-4 w-full" disabled={busy} onClick={restart}>{v.status === "cancelled" ? "Start again" : "Keep Nafaro"}</Button>}
        </div>
      </AppHeader>

      {owed.length > 0 && (
        <section className="mb-5 space-y-3">
          <h2 className="px-1 text-[17px] font-bold">To pay</h2>
          {owed.map((i) => (
            <div key={i.id} className="rounded-[18px] bg-paper p-4">
              <p className="num font-display text-[34px] font-extrabold leading-none tracking-[-0.03em]">{pkr(i.amount)}</p>
              <p className="mt-2.5"><Label i={i} today={today} /></p>
              <p className="mt-1 text-[14px] leading-snug text-ink-3">{month(i)}<br />{i.number} · {PLAN_LABEL[i.plan]} · {num(i.activeMembers)} active members</p>
              {i.note && <p className="mt-2 text-[15px] leading-snug text-ink-2">{i.note}</p>}
              {i.sentBackReason && <p className="mt-3 rounded-[14px] bg-overdue-soft px-4 py-3 text-[15px] leading-snug text-overdue">We couldn&apos;t find your transfer: {i.sentBackReason}. Check the transaction ID and enter it again.</p>}
              <div className="mt-4 space-y-2">
                {owner && <Button variant="primary" size="lg" className="w-full" onClick={() => setPaying(i)}>Pay</Button>}
                {owner && v.online && <Button className="w-full" disabled={busy} onClick={() => payOnline(i)}>{v.online.label}</Button>}
                <Link href={`/app/billing/invoice/${i.id}`} className="flex min-h-11 items-center justify-center gap-2 text-[15px] font-medium text-ink-2"><FileText size={17} aria-hidden /> See the invoice</Link>
              </div>
            </div>
          ))}
        </section>
      )}

      <Group title="Next invoice">
        <div className="p-4">
          {v.estimate ? (
            <>
              <p className="num font-display text-[28px] font-bold leading-none tracking-[-0.02em]">{pkr(v.estimate.amount)}</p>
              <p className="mt-1.5 text-[15px] font-medium">{fmtLongDate(v.estimate.on)}</p>
              <p className="mt-2 text-[14px] leading-snug text-ink-3">If you still have {num(v.activeMembers)} active {v.activeMembers === 1 ? "member" : "members"} that day. Members who left, are frozen or are over 30 days late don&apos;t count.</p>
              {notes.door && <p className="mt-2 text-[14px] leading-snug text-ink-3">{notes.door}</p>}
            </>
          ) : <p className="text-[15px] text-ink-2">None. Your plan {v.status === "cancelled" ? "has ended" : "is cancelled"}.</p>}
        </div>
      </Group>
      {notes.moved && <Note>{notes.moved}</Note>}

      {v.status !== "cancelled" && (
        <Group title="Plans">
          {PLANS.map((p) => (
            <div key={p} className="p-4">
              <p className="flex items-center justify-between gap-3 text-[17px] font-semibold">{PLAN_LABEL[p]}{(v.periodEnd ? v.plan : v.estimate?.plan) === p && <span className="flex items-center gap-1.5 text-[14px] font-medium text-paid"><Check size={16} aria-hidden /> Yours</span>}</p>
              <p className="mt-0.5 text-[15px] leading-snug text-ink-2">{PRICE_TEXT[p]}</p>
            </div>
          ))}
        </Group>
      )}
      {v.status !== "cancelled" && <p className="-mt-2 mb-6 px-1 text-[14px] leading-snug text-ink-3">Your plan follows your active members on the day of each invoice. {PRICE_TEXT.door}.</p>}

      {rest.length > 0 ? (
        <Group title={owed.length ? "Earlier invoices" : "Invoices"}>
          {rest.map((i) => <Row key={i.id} href={`/app/billing/invoice/${i.id}`} lead={<IconTile><FileText size={20} /></IconTile>} title={<span className="num">{pkr(i.amount)}</span>}
            sub={<><span className="block">{month(i)}</span><span className="block">{i.number} · {num(i.activeMembers)} active members</span>{i.status === "submitted" && <span className="block [overflow-wrap:anywhere]">Transaction {i.ref}</span>}{i.note && <span className="block">{i.note}</span>}<span className="mt-0.5 block"><Label i={i} today={today} /></span></>} />)}
        </Group>
      ) : !owed.length && <Group title="Invoices"><p className="px-4 py-4 text-[15px] leading-snug text-ink-2">No invoices yet. The first one comes when your free trial ends.</p></Group>}

      <p className="mb-8 px-1 text-[14px] leading-snug text-ink-3">Your members&apos; fees go straight to you and never pass through us.</p>
      {leave && <Group><Row title={<span className="text-overdue">Cancel my plan</span>} chevron={false} disabled={busy} onClick={() => setCancel(true)} /></Group>}

      <PayModal key={paying?.id ?? "none"} invoice={paying} view={v} onClose={() => setPaying(null)} />
      <CancelModal open={cancel} onClose={() => setCancel(false)} view={v} />
    </>
  );
}
