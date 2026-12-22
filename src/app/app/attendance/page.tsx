"use client";

import { Ban, CreditCard, Fingerprint, HelpCircle, KeyRound, QrCode, ScanFace, UserCheck } from "lucide-react";
import { useState } from "react";
import { DevicesPanel, QrPanel } from "@/components/door";
import { MemberDrawer, MemberPicker } from "@/components/gym";
import { RecordPaymentModal } from "@/components/payments";
import { useCan, useCanWrite, useMe, useToday } from "@/components/session";
import { Avatar, Button, cx, inputCls, PageHead, Panel, PanelHead, Pill, Tabs } from "@/components/ui";
import { act, api, useApi } from "@/lib/api";
import { METHOD_NAME, type AttendanceDay, type Checkin, type CheckinMethod } from "@/lib/door";
import { fmtDate, fmtTime } from "@/lib/format";

const ICON: Record<CheckinMethod, typeof Fingerprint> = { fingerprint: Fingerprint, face: ScanFace, card: CreditCard, pin: KeyRound, qr: QrCode, desk: UserCheck };

function DeskCheckIn({ onOpen, onPay }: { onOpen: (id: string) => void; onPay: (id: string) => void }) {
  const [last, setLast] = useState<{ id: string; ok: boolean; name: string; reason: string | null; at: string; repeat: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <Panel>
      <PanelHead title="Check in at the desk" sub="For someone without their phone, or when the machine is off" />
      <div className="p-5">
        <div className={cx(busy && "pointer-events-none opacity-60")}>
          <MemberPicker key={round} onPick={async (m) => {
            setBusy(true);
            const r = await act(() => api.post<{ ok: boolean; name: string; reason: string | null; at: string; repeat: boolean }>("/api/checkins", { memberId: m.id }));
            setBusy(false);
            if (r) { setLast({ id: m.id, ...r }); setRound((n) => n + 1); }
          }} />
        </div>
        {last && (
          <div key={last.at + last.id} className={cx("anim-pop mt-4 rounded-[14px] p-4", last.ok ? "bg-paid-soft" : "bg-overdue-soft")} role="status">
            <p className={cx("font-display text-[22px] font-semibold leading-tight", last.ok ? "text-paid" : "text-overdue")}>{last.ok ? "Come in" : "Not today"}</p>
            <p className="mt-1 text-sm text-ink-2">{last.name} · {fmtTime(last.at)}{last.reason && ` · ${last.reason}`}{last.repeat && " · already noted for this visit"}</p>
            {!last.ok && <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="dark" onClick={() => onPay(last.id)}>Take payment now</Button><Button size="sm" onClick={() => onOpen(last.id)}>Open member</Button></div>}
          </div>
        )}
      </div>
    </Panel>
  );
}

function Row({ c, onOpen, onPay }: { c: Checkin; onOpen: (id: string) => void; onPay: (id: string) => void }) {
  const Icon = ICON[c.method];
  const override = useCan("override"), desk = useCan("payments"), canWrite = useCanWrite();
  const [busy, setBusy] = useState(false);
  return (
    <li className="px-5 py-2.5 text-sm">
      <div className="flex items-center gap-3">
        <span className="w-[64px] shrink-0 text-ink-3">{fmtTime(c.at)}</span>
        {c.memberId ? (
          <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onOpen(c.memberId!)}><Avatar name={c.memberName ?? "?"} size={26} /><span className="truncate">{c.memberName}</span></button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-ink-2"><HelpCircle size={20} className="shrink-0" /><span className="truncate">{/^\d+$/.test(c.code ?? "") ? `Number ${c.code} isn't in GymDost` : "Unknown card or finger"}</span></span>
        )}
        <span className="text-ink-3" title={METHOD_NAME[c.method]}><Icon size={15} aria-label={METHOD_NAME[c.method]} /></span>
        {c.result === "allowed" ? <Pill tone="ok">In</Pill> : c.result === "blocked" ? <Pill tone="bad"><Ban size={11} /> Turned away</Pill> : <Pill>Unknown</Pill>}
      </div>
      {c.result === "blocked" && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 sm:pl-[76px]">
          <span className="text-xs text-ink-3">{c.reason}{c.deviceName && ` · ${c.deviceName}`}</span>
          {c.letIn && <span className="text-xs font-medium text-overdue">The machine didn&apos;t have the pause yet, so the door may have opened.</span>}
          {desk && canWrite && <button className="text-xs font-medium underline" onClick={() => onPay(c.memberId!)}>Take payment</button>}
          {override && canWrite && <button className="text-xs font-medium underline disabled:opacity-50" disabled={busy} onClick={async () => { setBusy(true); await act(() => api.post(`/api/members/${c.memberId}/action`, { action: "override", reason: "Turned away at the door" }), { title: `Door open for ${c.memberName} for 24 hours` }); setBusy(false); }}>Let in for 24 hours</button>}
        </div>
      )}
    </li>
  );
}

export default function AttendancePage() {
  const { role } = useMe();
  const today = useToday();
  const [date, setDate] = useState<string | null>(null);
  const [show, setShow] = useState<"all" | "blocked">("all");
  const [limit, setLimit] = useState(100);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [pay, setPay] = useState<string | null>(null);
  const day = date ?? today, live = day === today;
  const { data, error, loading } = useApi<AttendanceDay>(`/api/checkins?show=${show}&limit=${limit}${live ? "" : `&date=${day}`}`, { refreshInterval: live ? 8000 : 0 });
  const trainer = role === "trainer", canWrite = useCanWrite();
  const n = data?.counts;
  const peak = n && Math.max(...n.hours) > 0 ? n.hours.indexOf(Math.max(...n.hours)) : null;
  const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;

  return (
    <>
      <PageHead title="Door & check-ins"
        sub={trainer ? "When your clients came in." : "Every scan at the door, the QR check-ins and the desk. When a fee goes past the grace period the door stops the member, and lets them in again soon after the payment is recorded."} />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["People in", n?.people], ["Turned away", n?.blocked], ["Unknown scans", n?.unknown], ["Busiest hour", peak === null ? "–" : hour(peak)]] as const).map(([label, v]) => (
          <Panel key={label} className="px-4 py-3"><p className="text-xs text-ink-3">{label}</p><p className={cx("font-display text-[24px] font-semibold", label === "Turned away" && !!v && "text-overdue")}>{v ?? "…"}</p></Panel>
        ))}
      </div>
      <div className={cx("grid items-start gap-4", !trainer && "lg:grid-cols-[1fr_360px]")}>
        <div className="grid gap-4">
          <Panel>
            <PanelHead title={live ? "Today" : fmtDate(day, { weekday: "long", day: "numeric", month: "long" })} sub={live ? "Newest first. Updates by itself." : "Newest first"}
              action={<div className="flex flex-wrap justify-end gap-2">
                <input type="date" aria-label="Day" className={inputCls} style={{ width: "auto" }} value={day} max={today} onChange={(e) => setDate(e.target.value && e.target.value !== today ? e.target.value : null)} />
                <Tabs value={show} onChange={setShow} items={[{ value: "all", label: "All" }, { value: "blocked", label: `Not let in${n ? ` ${n.blocked + n.unknown}` : ""}` }]} />
              </div>} />
            {error && <p className="border-b border-line px-5 py-3 text-sm text-overdue" role="alert">{data ? "Couldn't refresh. " : ""}{error.message}</p>}
            <ul className="max-h-[560px] divide-y divide-line overflow-auto">
              {loading && !data && <li className="px-5 py-8 text-center text-sm text-ink-3">Loading…</li>}
              {data?.items.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">{show === "blocked" ? "Nobody was turned away." : "No scans yet."}</li>}
              {data?.items.map((c) => <Row key={c.id} c={c} onOpen={setDrawer} onPay={setPay} />)}
            </ul>
            {data?.more && <div className="border-t border-line p-3 text-center"><Button size="sm" onClick={() => setLimit((l) => Math.min(1000, l + 200))} disabled={limit >= 1000}>Show more</Button></div>}
          </Panel>
          {!trainer && canWrite && <DeskCheckIn onOpen={setDrawer} onPay={setPay} />}
        </div>
        {!trainer && <div className="grid gap-4"><DevicesPanel /><QrPanel /></div>}
      </div>
      {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
    </>
  );
}
