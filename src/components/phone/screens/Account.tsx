"use client";
import { Laptop, LogOut, KeyRound, ShieldCheck, Smartphone } from "lucide-react";
import { useCallback, useState } from "react";
import { signOut } from "@/components/AppShell";
import { describeDevice, useChangePassword, useDevices, type Device } from "@/components/account";
import { useMe } from "@/components/session";
import { TwoStep } from "@/components/TwoStep";
import { Avatar, Button, Drawer, Field, inputCls, Modal, Pill } from "@/components/ui";
import { displayPhone, timeAgo } from "@/lib/format";
import { toast } from "@/lib/toast";
import { ROLE_LABEL } from "@/lib/types";
import { ChangeGymRow } from "../ChangeGym";
import { InstallRow } from "../install";
import { AppHeader, Group, IconTile, Nothing, Row, Waiting } from "../kit";

type Open = null | "twostep" | "password" | "others" | Device;

/** My account in the phone app: who you are, how you sign in, and where you are signed in. */
export function AccountPhone() {
  const me = useMe(), { user } = me;
  const { devices, error, reload, signOutOne, signOutOthers } = useDevices();
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);
  const contact = [user.phone && displayPhone(user.phone), user.email].filter(Boolean) as string[];
  const others = (devices?.length ?? 1) - 1;
  return (
    <>
      <AppHeader title="My account">
        <div className="mt-4 flex items-center gap-3 rounded-[16px] bg-iron-2 p-3.5">
          <Avatar name={user.name} size={52} />
          <div className="min-w-0 flex-1">
            <p className="text-[17px] font-semibold leading-snug">{user.name}</p>
            <p className="truncate text-[14px] text-white/65">{ROLE_LABEL[me.role!]} at {me.gym!.name}</p>
            {contact.map((c) => <p key={c} className="num truncate text-[14px] text-white/65">{c}</p>)}
          </div>
        </div>
      </AppHeader>

      <Group title="Signing in">
        <Row onClick={() => setOpen("twostep")} lead={<IconTile tone={user.totpEnabled ? "soft" : "yellow"}><ShieldCheck size={20} /></IconTile>} title="2-step login" sub={user.totpEnabled ? "Asks for a code as well" : "Not on yet. Takes two minutes"} trail={<Pill tone={user.totpEnabled ? "ok" : "neutral"}>{user.totpEnabled ? "On" : "Off"}</Pill>} />
        <Row onClick={() => setOpen("password")} lead={<IconTile><KeyRound size={20} /></IconTile>} title="Change password" sub="Signs out your other devices" />
      </Group>

      {devices ? (
        <Group title="Signed-in devices">
          {devices.map((d) => {
            const { what, how } = describeDevice(d);
            const lead = <IconTile>{/phone|iPad|tablet/i.test(what) ? <Smartphone size={20} /> : <Laptop size={20} />}</IconTile>;
            return d.current
              ? <Row key={d.id} lead={lead} title={what} sub={`${how} · In use now`} trail={<Pill tone="ok">This device</Pill>} />
              : <Row key={d.id} lead={lead} title={what} sub={`${how} · Last used ${timeAgo(d.lastSeenAt)}`} onClick={() => setOpen(d)} />;
          })}
          {others > 1 && <button type="button" onClick={() => setOpen("others")} className="flex min-h-[56px] w-full items-center justify-center px-4 text-[16px] font-medium text-overdue active:bg-chalk">Sign out the others</button>}
        </Group>
      ) : error ? <div className="mb-5"><Nothing title="Your devices couldn't be loaded" body={error.message} action={<Button onClick={() => void reload()}>Try again</Button>} /></div>
        : <div className="mb-5"><Waiting rows={2} /></div>}

      <Group>
        {/* A trainer's bar has no More, where these are for everyone else. */}
        {me.role === "trainer" && <><InstallRow /><ChangeGymRow /></>}
        <Row onClick={signOut} chevron={false} lead={<IconTile><LogOut size={20} /></IconTile>} title="Sign out" sub="On this device only" />
      </Group>

      {open === "twostep" && <TwoStepScreen onClose={close} />}
      <Modal open={open === "password"} onClose={close} title="Change password"><PasswordForm onDone={close} /></Modal>
      <Modal open={open === "others"} onClose={close} title="Sign out the others?">
        <p className="text-[15px] leading-relaxed text-ink-2">You stay signed in here. {others} other {others === 1 ? "device needs" : "devices need"} your password to get back in.</p>
        <Button variant="danger" size="lg" className="mt-5 w-full" onClick={async () => { if (await signOutOthers()) close(); }}>Sign out the others</Button>
      </Modal>
      <Modal open={!!open && typeof open === "object"} onClose={close} title={open && typeof open === "object" ? describeDevice(open).what : ""}>
        {open && typeof open === "object" && <DeviceDetail device={open} onSignOut={async () => { if (await signOutOne(open)) close(); }} />}
      </Modal>
    </>
  );
}

function DeviceDetail({ device, onSignOut }: { device: Device; onSignOut: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const facts = [["Used with", describeDevice(device).how], ["Last used", timeAgo(device.lastSeenAt)], ["Signed in", timeAgo(device.createdAt)], ["Internet address", device.ip || "Not known"]];
  return (
    <>
      <dl className="divide-y divide-line">
        {facts.map(([k, v]) => <div key={k} className="flex items-baseline justify-between gap-4 py-3 text-[15px]"><dt className="shrink-0 text-ink-3">{k}</dt><dd className="min-w-0 break-all text-right font-medium">{v}</dd></div>)}
      </dl>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-3">Lost it, or don&apos;t know it? Sign it out, then change your password.</p>
      <Button variant="danger" size="lg" className="mt-4 w-full" disabled={busy} onClick={async () => { setBusy(true); await onSignOut(); setBusy(false); }}>{busy ? "One moment…" : "Sign out this device"}</Button>
    </>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const pw = useChangePassword();
  return (
    <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await pw.save()) onDone(); }}>
      <Field label="Current password"><input type="password" className={inputCls} value={pw.current} onChange={(e) => pw.setCurrent(e.target.value)} autoComplete="current-password" enterKeyHint="next" /></Field>
      <Field label="New password" hint="At least 8 characters. Your other devices are signed out."><input type="password" className={inputCls} value={pw.next} onChange={(e) => pw.setNext(e.target.value)} autoComplete="new-password" enterKeyHint="done" /></Field>
      <Button variant="dark" size="lg" type="submit" className="w-full" disabled={!pw.ready}>{pw.busy ? "One moment…" : "Change password"}</Button>
    </form>
  );
}

function TwoStepScreen({ onClose }: { onClose: () => void }) {
  const [codesOpen, setCodesOpen] = useState(false);
  // The recovery codes are shown once. A Back pressed by habit must not lose them.
  const leave = useCallback(() => (codesOpen ? toast({ tone: "warn", title: "Save your recovery codes first", body: "They won't be shown again. Then tap “I've saved them”." }) : onClose()), [codesOpen, onClose]);
  return (
    <Drawer open onClose={leave} title="2-step login">
      <div className="px-4 pt-5">
        {!codesOpen && <p className="mb-4 px-1 text-[15px] leading-relaxed text-ink-2">Signing in asks for a code from your authenticator app as well as your password. So a stolen password isn&apos;t enough. Owners and managers should turn it on.</p>}
        <div className="rounded-[18px] bg-paper"><TwoStep onCodes={setCodesOpen} /></div>
      </div>
    </Drawer>
  );
}
