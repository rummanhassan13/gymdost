"use client";
import { Ban, Check, CheckCircle2, ChevronRight, MessageCircle, MessageSquareText, ShieldQuestion } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { HourChart } from "@/components/HourChart";
import { clock, inboxText, lateText, memberFigures, plural, SETUP, useTodayScreen } from "@/components/today";
import { Avatar, Button, cx } from "@/components/ui";
import { todayIn } from "@/lib/dates";
import { fmtDate, fmtTime, num, pkr } from "@/lib/format";
import { requestTitle } from "@/lib/members";
import type { Dashboard, SetupStep } from "@/lib/money";
import { can } from "@/lib/types";
import { BowlGauge } from "../Bowl";
import { InstallCard } from "../install";
import { AppHeader, Figure, Group, IconTile, Nothing, Row, Waiting } from "../kit";
import { PersonRow, RoundAction, Whole } from "./PersonRow";

type Screen = ReturnType<typeof useTodayScreen>;
/** Rows before "See all": the screen stays a glance. */
const LATE = 5, NEWS = 3;
const GOES: Record<string, string> = { active: "/app/members", week: "/app/renewals", overdue: "/app/renewals" };

/* ---------- the dark part ---------- */

/** One figure as large as fits beside "PKR" on the narrowest phone. */
function Big({ unit, n, after }: { unit?: string; n: number; after?: string }) {
  const s = num(n), size = s.length <= 7 ? 64 : s.length <= 9 ? 52 : s.length <= 11 ? 43 : 34;
  return (
    <p className="mt-1 flex items-baseline gap-x-2 whitespace-nowrap font-display font-extrabold leading-none tracking-[-0.035em]" style={{ fontSize: size }}>
      {unit && <span className="text-[19px] font-bold tracking-normal text-white/65">{unit} </span>}{s}{after && <span className="text-[22px] font-bold tracking-[-0.01em] text-white/65"> {after}</span>}
    </p>
  );
}

function Hero({ d, pct, today, totals }: { d?: Dashboard; pct: number; today: string; totals: boolean }) {
  const label = <p className="text-[15px] text-white/65">{totals ? `Fees collected in ${fmtDate(today, { month: "long" })}` : "Payments today"}</p>;
  if (!d) return (
    <div className="mt-6" role="status" aria-label="Loading">
      {label}
      <span className="wait mt-2 block h-[54px] w-3/5 rounded-[14px] bg-iron-3!" />
      {totals && <div className="mt-6 flex items-center gap-5"><span className="flex-1 space-y-2.5"><span className="wait block h-5 w-4/5 rounded-full bg-iron-3!" /><span className="wait block h-4 w-3/5 rounded-full bg-iron-3!" /></span><span className="wait block h-[88px] w-[116px] rounded-[20px] bg-iron-3!" /></div>}
    </div>
  );
  const m = d.money;
  if (!m) return (
    <div className="mt-6">
      {label}
      <Big n={d.paidToday} after={d.paidToday === 1 ? "payment" : "payments"} />
      <p className="mt-3 text-[15px] text-white/65">Totals are for the owner and manager.</p>
    </div>
  );
  const some = m.expected > 0;
  return (
    <div className="mt-6">
      {label}
      <Big unit="PKR" n={m.collected} />
      <div className="mt-5 flex items-center gap-5">
        <div className="min-w-0 flex-1 text-[15px] leading-snug text-white/80">
          {some ? (
            <>
              <p><span className="mr-1 font-display text-[27px] font-extrabold leading-none tracking-[-0.02em] text-marigold">{pct}%</span> of <Whole>{pkr(m.expected)}</Whole> expected</p>
              <p className="mt-1.5 text-white/65">{m.outstanding > 0 ? <><Whole className="font-medium text-white">{pkr(m.outstanding)}</Whole> still to collect from {plural(m.outstandingCount, "member")}</> : "Everyone due this month has paid."}</p>
            </>
          ) : <p>Nothing is due this month yet.</p>}
        </div>
        <div className="shrink-0" {...(some && { role: "meter", "aria-valuenow": pct, "aria-valuemin": 0, "aria-valuemax": 100, "aria-label": "Collected against expected" })}>
          <BowlGauge share={some ? m.collected / m.expected : 0} className="h-auto w-[116px]" />
        </div>
      </div>
    </div>
  );
}

/* ---------- what needs an answer ---------- */

function Waits({ d, me, boss, empty }: Screen & { d: Dashboard }) {
  const { inbox, requests } = d, first = requests[0];
  // Today carries five requests at most; the menu's count has them all
  const asked = requests.length < 5 ? requests.length : Math.max(requests.length, me.pendingApprovals);
  if (!inbox.pending && !asked && !me.toSend) return empty ? null : (
    <p className="mb-5 flex items-center gap-3 rounded-[18px] bg-paper px-4 py-3.5 text-[15px] leading-snug"><CheckCircle2 size={22} aria-hidden className="shrink-0 text-paid" /> All caught up. Nothing is waiting for you.</p>
  );
  return (
    <section aria-label="Waiting for you" className="mb-6">
      {inbox.pending > 0 && (
        <Link href="/app/inbox" className="flex items-center gap-4 rounded-[18px] bg-marigold py-4 pl-4 pr-3 text-iron transition-transform active:scale-[.985]">
          <span className="min-w-9 text-center font-display text-[46px] font-extrabold leading-none tracking-[-0.03em]">{num(inbox.pending)}</span>
          <span className="min-w-0 flex-1">
            <span className="block text-[18px] font-semibold leading-tight">{inbox.pending === 1 ? "receipt to check" : "receipts to check"}</span>
            <span className="mt-1 block text-[14px] leading-snug">{inboxText(inbox)}</span>
          </span>
          <ChevronRight size={22} aria-hidden className="shrink-0" />
        </Link>
      )}
      {(asked > 0 || me.toSend > 0) && (
        <div className={cx("overflow-hidden rounded-[18px] bg-paper [&>*+*]:border-t [&>*+*]:border-line", inbox.pending > 0 && "mt-3")}>
          {asked > 0 && <Row href="/app/approvals" lead={<IconTile tone="dark"><ShieldQuestion size={20} /></IconTile>} title={boss ? `${plural(asked, "request")} to answer` : `${plural(asked, "request")} waiting`}
            sub={<>{requestTitle(first)} for {first.memberName}{first.requestedName && `, asked by ${first.requestedName}`}{asked > 1 && `, and ${num(asked - 1)} more`}{!boss && ". The owner or manager answers."}</>} />}
          {me.toSend > 0 && <Row href="/app/whatsapp" lead={<IconTile tone="dark"><MessageSquareText size={20} /></IconTile>} title={`${plural(me.toSend, "message")} to send`} sub="Written and ready for WhatsApp" />}
        </div>
      )}
    </section>
  );
}

/* ---------- the rest ---------- */

function Setup({ steps }: { steps: SetupStep[] }) {
  const done = steps.filter((s) => s.done);
  return (
    <Group title="Getting started" action={
      <span className="flex items-center gap-2 text-[14px] text-ink-3">{done.length} of {steps.length} done<span aria-hidden className="flex gap-1">{steps.map((s, i) => <span key={s.key} className={cx("size-2 rounded-full", i < done.length ? "bg-marigold" : "bg-line-strong")} />)}</span></span>
    }>
      {steps.filter((s) => !s.done).map((s) => <Row key={s.key} href={SETUP[s.key].href} title={SETUP[s.key].title} sub={SETUP[s.key].body} />)}
      {done.map((s) => <p key={s.key} className="flex min-h-12 items-center gap-2.5 px-4 text-[15px] text-ink-3"><Check size={18} aria-label="Done" className="shrink-0 text-paid" />{SETUP[s.key].title}</p>)}
    </Group>
  );
}

const Quiet = ({ title, children }: { title: string; children: ReactNode }) => <p className="px-4 py-4 text-[15px] leading-snug text-ink-3"><span className="block font-medium text-ink">{title}</span>{children}</p>;

function Nudge({ d, today, empty, canWrite, canMessage, remindLabel, remind, openMember }: Screen & { d: Dashboard }) {
  const { rows, total } = d.nudge;
  return (
    <Group title="Needs a nudge" action={canWrite && canMessage.length > 1 && <Button size="sm" variant="wa" className="app:h-11!" onClick={() => remind(canMessage)}><MessageCircle size={17} aria-hidden /> {remindLabel}</Button>}>
      {rows.length === 0 ? <Quiet title={empty ? "No members yet" : "Nobody is late"}>{empty ? "Once members are in, anyone whose fee is due shows here." : "Everyone's fee is up to date today."}</Quiet> : (
        <ul aria-label="Due today and overdue, oldest first" className="divide-y divide-line">
          {rows.slice(0, LATE).map((m) => (
            <PersonRow key={m.id} avatar name={m.name} onOpen={() => openMember(m.id)}
              line={<><Whole className={m.status === "overdue" ? "text-overdue" : "text-due"}>{lateText(m, today)}</Whole> · <Whole>{pkr(m.owed)}</Whole></>}
              note={(!m.access || m.lastReminder) && <>{!m.access && <Whole className="text-overdue"><Ban size={12} aria-hidden className="-mt-0.5 mr-1 inline" />door paused</Whole>}{!m.access && m.lastReminder && " · "}{m.lastReminder && <Whole>reminded {fmtDate(m.lastReminder.at)}</Whole>}</>}>
              {canWrite && m.canMessage && m.owed > 0 && <RoundAction tone="wa" label={`Remind ${m.name}`} onClick={() => remind([m.id])}><MessageCircle size={20} aria-hidden /></RoundAction>}
            </PersonRow>
          ))}
        </ul>
      )}
      {total > LATE && <Link href="/app/renewals" className="flex min-h-[52px] items-center justify-between px-4 text-[15px] font-medium active:bg-chalk">See all {num(total)} under Renewals <ChevronRight size={18} aria-hidden className="-mr-1 text-line-strong" /></Link>}
    </Group>
  );
}

const More = ({ href, children }: { href: string; children: ReactNode }) => <Link href={href} className="-my-1.5 -mr-1 flex h-11 items-center gap-0.5 pl-3 text-[15px] font-medium text-ink-2">{children} <ChevronRight size={17} aria-hidden /></Link>;

/** The first screen of the day: what came in, what waits for an answer, who to remind. */
export function TodayPhone() {
  const s = useTodayScreen(), { me, gym, today, d, error, reload, pct, windows } = s;
  if (me.role === "trainer") redirect("/app/members"); // their day is their clients
  const totals = d ? !!d.money : can(me.role, "totals") || me.role === "support";
  return (
    <>
      <AppHeader home title={`Today at ${gym.name}`} sub={fmtDate(today, { weekday: "long", day: "numeric", month: "long" })}
        action={<Link href="/app/account" aria-label="Your account" className="flex size-12 items-center justify-center rounded-full active:bg-white/15"><Avatar name={me.user.name} size={36} /></Link>}>
        {(d || !error) && <Hero d={d} pct={pct} today={today} totals={totals} />}
      </AppHeader>
      <InstallCard />
      {!d ? (error ? <Nothing title="Today's numbers couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : <Waiting rows={5} />) : (
        <>
          {error && <p className="mb-4 rounded-[18px] bg-due-soft px-4 py-3 text-[14px] leading-snug text-due" role="status">These numbers may be old. {error.message}</p>}
          <Waits {...s} d={d} />
          {d.setup && <Setup steps={d.setup} />}
          <Nudge {...s} d={d} />
          <div className="mb-6 grid grid-cols-2 gap-3">
            {memberFigures(d.members).map((k) => <Figure key={k.key} label={k.label} value={k.value} note={k.note} bad={k.bad} href={GOES[k.key]} />)}
          </div>
          <Group title={`${plural(d.checkins.today, "check-in")} today`} action={<More href="/app/attendance">See who</More>}>
            <div className="px-4 pb-4 pt-3.5">
              {d.checkins.blocked > 0 && <p className="mb-3 flex items-center gap-1.5 text-[14px] text-overdue"><Ban size={15} aria-hidden /> {num(d.checkins.blocked)} turned away at the door</p>}
              <HourChart counts={d.checkins.counts} avg={d.checkins.usual} currentHour={d.checkins.hour} />
            </div>
          </Group>
          {d.summary && (
            <Group title="Tonight's summary">
              <p className="px-4 py-3 text-[14px] leading-snug text-ink-3">{d.summary.on ? `Ready to send to the owner on WhatsApp at ${clock(d.summary.time)}` : "Turned off. You can turn it on in Settings."}</p>
              <div className="border-t-0! bg-[#efeae2] p-4"><p className="max-w-[92%] whitespace-pre-line rounded-2xl rounded-bl-md bg-white px-3.5 py-2.5 text-[15px] leading-relaxed [overflow-wrap:anywhere]">{d.summary.text}</p></div>
            </Group>
          )}
          {d.audit && (
            <Group title="Audit trail" action={<More href="/app/payments">All payments</More>}>
              {d.audit.length === 0 ? <Quiet title="Nothing yet">Every payment, reversal and door override shows here, with who did it.</Quiet>
                : d.audit.slice(0, NEWS).map((a) => <Row key={a.id} title={a.action} trail={<span className="text-[13px] text-ink-3">{todayIn(gym.timezone, new Date(a.at)) === today ? fmtTime(a.at) : fmtDate(a.at)}</span>} sub={<span className="[overflow-wrap:anywhere]">{a.detail} · {a.actor}</span>} />)}
            </Group>
          )}
        </>
      )}
      {windows}
    </>
  );
}
