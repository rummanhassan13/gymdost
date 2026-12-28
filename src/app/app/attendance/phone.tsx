"use client";
import { Ban, Check, ChevronLeft, ChevronRight, DoorOpen, HelpCircle, ScanLine } from "lucide-react";
import { useState } from "react";
import { useLetIn } from "@/components/check-in";
import { DevicesPanel, QrPanel } from "@/components/door";
import { CheckInSheet } from "@/components/phone/CheckInSheet";
import { AppHeader, Chips, Figure, Group, IconTile, Nothing, Waiting } from "@/components/phone/kit";
import { useCan, useCanWrite } from "@/components/session";
import { Avatar, Button, cx } from "@/components/ui";
import { addDays } from "@/lib/dates";
import { METHOD_NAME, type Checkin } from "@/lib/door";
import { fmtDate, fmtTime } from "@/lib/format";
import type { Attendance } from "./use-attendance";

/** Few enough that the machines and the QR code below stay within reach. */
const FIRST = 12;

export function AttendancePhone({ page }: { page: Attendance }) {
  const { trainer, today, day, live, show, setShow, setDay, setDrawer, setPay, data, error, loading, n } = page;
  const [checking, setChecking] = useState(false);
  const [shown, setShown] = useState(FIRST);
  const go = (d: string) => { setDay(d); setShown(FIRST); };
  const name = live ? "Today" : day === addDays(today, -1) ? "Yesterday" : fmtDate(day, { weekday: "short", day: "numeric", month: "long" });
  const items = data?.items ?? [];
  const arrow = "flex size-12 shrink-0 items-center justify-center rounded-[14px] active:bg-chalk disabled:opacity-30";
  return (
    <>
      <AppHeader title="Door & check-ins" sub={trainer ? "When your clients came in." : "Every scan at the door, by QR code and at the desk."} />

      <div className="mb-3 flex items-center rounded-[18px] bg-paper p-1">
        <button type="button" aria-label="The day before" className={arrow} onClick={() => go(addDays(day, -1))}><ChevronLeft size={22} /></button>
        <label className="relative flex h-12 min-w-0 flex-1 items-center justify-center rounded-[14px] focus-within:shadow-[0_0_0_2px_var(--color-marigold)]">
          <span className="truncate text-[17px] font-semibold">{name}</span>
          <input type="date" aria-label="Day" value={day} max={today} onChange={(e) => go(e.target.value)} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* it opens by itself here */ } }}
            className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0" />
        </label>
        <button type="button" aria-label="The day after" className={arrow} disabled={live} onClick={() => go(addDays(day, 1))}><ChevronRight size={22} /></button>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-3">
        {page.figures.map(([label, v]) => <Figure key={label} label={label} value={v ?? "…"} bad={label === "Turned away" && !!v} />)}
      </div>

      {page.canCheckIn && <Button variant="dark" size="lg" className="mb-6 w-full" onClick={() => setChecking(true)}><DoorOpen size={21} aria-hidden /> Check someone in</Button>}

      <Chips label="Which scans" value={show} onChange={(v) => { setShow(v); setShown(FIRST); }} items={[{ value: "all", label: "All" }, { value: "blocked", label: "Not let in", count: n && n.blocked + n.unknown }]} />
      {error && <p className="mb-3 rounded-[18px] bg-overdue-soft px-4 py-3 text-[15px] leading-snug text-overdue" role="alert">{data ? "Couldn't refresh. " : ""}{error.message} <button type="button" className="-my-3 inline-flex min-h-11 items-center font-medium underline" onClick={() => page.reload()}>Try again</button></p>}
      {loading && !data ? <Waiting rows={5} />
        : data && !items.length ? <Nothing title={show === "blocked" ? "Nobody was turned away" : "No scans yet"} body={live ? "New scans show up here by themselves." : undefined} />
        : items.length > 0 && (
          <Group>
            {items.slice(0, shown).map((c) => <Scan key={c.id} c={c} onOpen={setDrawer} onPay={setPay} />)}
            {(items.length > shown || (data?.more && page.limit < 1000)) && (
              <button type="button" className="flex min-h-[52px] w-full items-center justify-center text-[15px] font-medium active:bg-chalk" onClick={() => { if (shown + 100 > items.length && data?.more) page.more(); setShown(shown + 100); }}>Show more</button>
            )}
          </Group>
        )}
      {live && items.length > 0 && <p className="-mt-2 mb-6 px-1 text-[13px] text-ink-3">Newest first. Updates by itself.</p>}

      {!trainer && (
        <div className="mt-6 grid gap-4">
          <DevicesPanel />
          <QrPanel />
          <p className="px-1 text-[14px] leading-snug text-ink-3">When a fee goes past the grace period the door stops the member, and lets them in again soon after the payment is recorded.</p>
        </div>
      )}
      {checking && <CheckInSheet onClose={() => setChecking(false)} onOpen={(id) => { setChecking(false); setDrawer(id); }} onPay={(id) => { setChecking(false); setPay(id); }} />}
    </>
  );
}

function Scan({ c, onOpen, onPay }: { c: Checkin; onOpen: (id: string) => void; onPay: (id: string) => void }) {
  const override = useCan("override"), desk = useCan("payments"), canWrite = useCanWrite();
  const { letIn, busy } = useLetIn();
  const known = !!c.memberId;
  const inside = (
    <>
      {known ? <Avatar name={c.memberName ?? "?"} size={40} /> : <IconTile>{c.code ? <HelpCircle size={20} /> : <ScanLine size={20} />}</IconTile>}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate text-[16px] font-medium leading-snug">{known ? c.memberName : /^\d+$/.test(c.code ?? "") ? `Number ${c.code} isn't in Nafaro` : "Unknown card or finger"}</span>
          <span className="num shrink-0 text-[14px] text-ink-3">{fmtTime(c.at)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-[14px] leading-snug text-ink-3">
          <span className={cx("inline-flex shrink-0 items-center gap-1 font-medium", c.result === "allowed" ? "text-paid" : c.result === "blocked" ? "text-overdue" : "text-ink-2")}>
            {c.result === "allowed" ? <><Check size={15} strokeWidth={2.8} aria-hidden />In</> : c.result === "blocked" ? <><Ban size={14} aria-hidden />Turned away</> : "Unknown"}
          </span>
          <span className="min-w-0 truncate">· {METHOD_NAME[c.method]}{c.deviceName && `, ${c.deviceName}`}</span>
        </span>
      </span>
    </>
  );
  const look = "flex min-h-[68px] w-full items-center gap-3 px-4 py-2.5 text-left";
  const acts = c.result === "blocked" && canWrite && (desk || override);
  return (
    <div>
      {known ? <button type="button" className={cx(look, "active:bg-chalk")} onClick={() => onOpen(c.memberId!)}>{inside}</button> : <div className={look}>{inside}</div>}
      {c.result === "blocked" && (c.reason || c.letIn || acts) && (
        <div className="-mt-1 pb-3.5 pl-[68px] pr-4 text-[14px] leading-snug">
          {c.reason && <p className="text-ink-2">{c.reason}</p>}
          {c.letIn && <p className="mt-1 font-medium text-overdue">The machine didn&apos;t have the pause yet, so the door may have opened.</p>}
          {acts && (
            <div className="-ml-[52px] mt-2.5 flex flex-wrap gap-2 [&>*]:h-11 [&>*]:flex-auto [&>*]:px-3 [&>*]:text-[14px]">
              {desk && <Button onClick={() => onPay(c.memberId!)}>Take payment</Button>}
              {override && <Button disabled={busy} onClick={() => letIn(c.memberId!, c.memberName)}>Let in for 24 hours</Button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
