"use client";

import { Ban, CheckCircle2, Fingerprint, QrCode, RefreshCw, Search, Wifi } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { MemberDrawer, RecordPaymentModal } from "@/components/gym";
import { Avatar, Button, inputCls, PageHead, Panel, PanelHead, Pill, StatusBadge, Tabs, cx } from "@/components/ui";
import { fmtTime, startOfDay, timeAgo } from "@/lib/format";
import { memberStatus } from "@/lib/status";
import { useStore } from "@/lib/store";

export default function AttendancePage() {
  const members = useStore((s) => s.members);
  const checkins = useStore((s) => s.checkins);
  const settings = useStore((s) => s.settings);
  const { simulateCheckin, overrideAccess, syncDevice, toast } = useStore.getState();
  const [q, setQ] = useState("");
  const [result, setResult] = useState<{ id: string; ok: boolean; at: string } | null>(null);
  const [method, setMethod] = useState<"fingerprint" | "qr">("fingerprint");
  const [pay, setPay] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<string | null>(null);
  const [qr, setQr] = useState("");
  const [feed, setFeed] = useState<"all" | "blocked">("all");

  useEffect(() => {
    QRCode.toString(`https://gymdost.app/checkin/iron-republic`, { type: "svg", margin: 1, color: { dark: "#18252b", light: "#ffffff" } })
      .then(setQr)
      .catch(() => setQr(""));
  }, []);

  const byId = useMemo(() => new Map(members.map((m) => [m.id, m])), [members]);
  const today0 = startOfDay(new Date()).getTime();
  const todays = checkins.filter((c) => new Date(c.at).getTime() >= today0).reverse();
  const shown = feed === "blocked" ? todays.filter((c) => c.result === "blocked") : todays;
  const paused = members.filter((m) => !m.deviceEnabled).length;
  const matches = q.length < 2 ? [] : members.filter((m) => m.name.toLowerCase().includes(q.toLowerCase()) || m.code === q).slice(0, 6);
  const quick = useMemo(() => {
    const ok = members.find((m) => memberStatus(m) === "active" && m.deviceEnabled);
    const blocked = members.find((m) => memberStatus(m) === "overdue" && !m.deviceEnabled);
    return [ok, blocked].filter(Boolean) as typeof members;
  }, [members]);

  const scan = (id: string) => {
    const r = simulateCheckin(id, method);
    setResult({ id, ok: r === "allowed", at: new Date().toISOString() });
    setQ("");
  };
  const rm = result ? byId.get(result.id) : undefined;

  return (
    <>
      <PageHead
        title="Door & check-ins"
        sub="The fingerprint device reports every scan to GymDost. When a fee goes past the grace period the member's fingerprint is switched off on the device, and switched back on the moment a payment is confirmed."
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <Panel>
          <PanelHead
            title="Fingerprint device"
            sub={settings.device.model}
            action={
              <Pill tone={settings.device.status === "online" ? "ok" : "bad"}>
                <Wifi size={12} /> {settings.device.status === "online" ? "Online" : "Offline"}
              </Pill>
            }
          />
          <dl className="grid grid-cols-2 gap-4 px-5 py-4 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Last heard from</dt>
              <dd>{timeAgo(settings.device.lastSeen)}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Members on device</dt>
              <dd>{members.length}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Access paused</dt>
              <dd className={cx(paused > 0 && "text-overdue")}>{paused} members</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Grace period</dt>
              <dd>{settings.graceDays} days after due date</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-ink-3">Connection</dt>
              <dd>
                Cloud push to <span className="font-medium">adms.gymdost.app</span>, port 443 · serial {settings.device.serial}
              </dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-xs text-ink-3">
            <span className="flex-1">If the internet drops, the device keeps its list and the door keeps working. Scans upload when it reconnects.</span>
            <Button
              size="sm"
              onClick={() => {
                const n = syncDevice();
                toast({ title: "Device synced", body: n ? `${n} access changes sent to the device.` : "Everything already matched.", tone: "ok" });
              }}
            >
              <RefreshCw size={14} /> Sync now
            </Button>
          </div>
        </Panel>

        <Panel>
          <PanelHead title="Try the door" sub="Simulate a member scanning in" action={<Tabs value={method} onChange={setMethod} items={[{ value: "fingerprint", label: "Fingerprint" }, { value: "qr", label: "QR" }]} />} />
          <div className="p-5">
            <div className="relative">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
              <input className={cx(inputCls, "pl-9")} placeholder="Member name or device ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a member to scan" />
            </div>
            {matches.length > 0 && (
              <ul className="mt-2 divide-y divide-line rounded-[10px] border border-line">
                {matches.map((m) => (
                  <li key={m.id}>
                    <button className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-chalk" onClick={() => scan(m.id)}>
                      <Avatar name={m.name} size={28} />
                      <span className="flex-1 text-sm">{m.name}</span>
                      <StatusBadge status={memberStatus(m)} />
                      <Fingerprint size={16} className="text-ink-3" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {!q && (
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <span className="self-center text-xs text-ink-3">Try:</span>
                {quick.map((m) => (
                  <Button key={m.id} size="sm" onClick={() => scan(m.id)}>
                    {m.name} <span className="text-ink-3">({memberStatus(m) === "overdue" ? "unpaid" : "paid"})</span>
                  </Button>
                ))}
              </div>
            )}

            {result && rm && (
              <div key={result.at} className={cx("anim-pop mt-4 rounded-[14px] p-4", result.ok ? "bg-paid-soft" : "bg-overdue-soft")}>
                <div className="flex items-center gap-3">
                  {result.ok ? <CheckCircle2 size={30} className="text-paid" /> : <Ban size={30} className="text-overdue" />}
                  <div className="flex-1">
                    <p className={cx("font-display text-[22px] font-semibold leading-tight", result.ok ? "text-paid" : "text-overdue")} style={{ fontFamily: "var(--font-display)" }}>
                      {result.ok ? "Door opened" : "Door stays shut"}
                    </p>
                    <p className="text-sm text-ink-2">
                      {rm.name} · {fmtTime(result.at)}
                      {!result.ok && ` · ${checkins.at(-1)?.reason}`}
                    </p>
                  </div>
                </div>
                {!result.ok && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="dark" onClick={() => setPay(rm.id)}>
                      Take payment now
                    </Button>
                    <Button size="sm" onClick={() => overrideAccess(rm.id)}>
                      Let in for 24 hours
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_320px]">
        <Panel>
          <PanelHead
            title={`${todays.filter((c) => c.result === "allowed").length} check-ins today`}
            sub="Newest first"
            action={<Tabs value={feed} onChange={setFeed} items={[{ value: "all", label: "All" }, { value: "blocked", label: `Turned away ${todays.filter((c) => c.result === "blocked").length}` }]} />}
          />
          <ul className="max-h-[480px] divide-y divide-line overflow-auto">
            {shown.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">No scans yet.</li>}
            {shown.map((c) => {
              const m = byId.get(c.memberId);
              if (!m) return null;
              return (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <span className="w-[68px] shrink-0 text-ink-3">{fmtTime(c.at)}</span>
                  <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setDrawer(m.id)}>
                    <Avatar name={m.name} size={26} />
                    <span className="truncate">{m.name}</span>
                  </button>
                  <span className="text-xs text-ink-3">{c.method === "qr" ? <QrCode size={14} /> : <Fingerprint size={14} />}</span>
                  {c.result === "allowed" ? (
                    <Pill tone="ok">In</Pill>
                  ) : (
                    <Pill tone="bad">
                      <Ban size={11} /> Turned away
                    </Pill>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
        <Panel>
          <PanelHead title="QR check-in" sub="For gyms without a fingerprint device, or as a backup" />
          <div className="p-5 text-center">
            {qr ? <div className="mx-auto w-[180px]" dangerouslySetInnerHTML={{ __html: qr }} aria-label="Check-in QR code" role="img" /> : <div className="mx-auto size-[180px] rounded bg-chalk" />}
            <p className="mt-3 text-sm text-ink-2">Print and stick it at the entrance. Members scan it with their phone camera; their number is checked against their membership.</p>
          </div>
        </Panel>
      </div>

      {pay && <RecordPaymentModal open onClose={() => setPay(null)} memberId={pay} />}
      <MemberDrawer memberId={drawer} onClose={() => setDrawer(null)} />
    </>
  );
}
