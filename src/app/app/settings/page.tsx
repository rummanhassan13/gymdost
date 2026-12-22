"use client";

import { Download, KeyRound, Lock, RotateCcw, ShieldCheck, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import { download, toCsv } from "@/lib/csv";
import { displayPhone, normalisePhone, pkr, timeAgo } from "@/demo/format";
import { memberStatus, STATUS_LABEL } from "@/demo/status";
import { useStore } from "@/demo/store";
import type { Staff } from "@/demo/types";

const ROLE_RIGHTS: Record<Staff["role"], string> = {
  Owner: "Everything, including revenue, reversals and staff",
  Manager: "Members, payments, revenue. Can't manage staff",
  Receptionist: "Check-ins, record payments, confirm screenshots. No totals, no reversals",
  Trainer: "Their clients' attendance only",
};

export default function SettingsPage() {
  const settings = useStore((s) => s.settings);
  const staff = useStore((s) => s.staff);
  const plans = useStore((s) => s.plans);
  const members = useStore((s) => s.members);
  const payments = useStore((s) => s.payments);
  const role = useStore((s) => s.role);
  const { setSettings, addStaff, toggleTwoStep, resetDemo, toast } = useStore.getState();
  const [invite, setInvite] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [srole, setSrole] = useState<Staff["role"]>("Receptionist");
  const owner = role === "owner";

  const exportAll = () => {
    download(
      "gymdost-members.csv",
      toCsv(
        members.map((m) => ({
          "Device ID": m.code,
          Name: m.name,
          Phone: displayPhone(m.phone),
          Plan: plans.find((p) => p.id === m.planId)?.name,
          "Fee (PKR)": plans.find((p) => p.id === m.planId)?.price,
          "Joined": m.joinDate,
          "Next due": m.renewalDate,
          Status: STATUS_LABEL[memberStatus(m)],
          "WhatsApp opt-in": m.optIn ? "Yes" : "No",
          "Visits last 30 days": m.visits30,
        })),
      ),
    );
    setTimeout(
      () =>
        download(
          "gymdost-payments.csv",
          toCsv(
            payments.map((p) => ({
              Date: new Date(p.at).toLocaleString("en-GB"),
              Member: members.find((m) => m.id === p.memberId)?.name,
              "Amount (PKR)": p.amount,
              Method: p.method,
              "Transaction ID": p.ref ?? "",
              "Recorded by": p.recordedBy,
              Status: p.status,
            })),
          ),
        ),
      400,
    );
    toast({ title: "Export ready", body: "Two files: members and payments. Both open in Excel.", tone: "ok" });
  };

  return (
    <>
      <PageHead title="Settings" sub="Gym details, staff access, and your data." />

      {!owner && (
        <Panel className="mb-4 flex items-center gap-3 p-4 text-sm text-ink-2">
          <Lock size={18} /> Receptionists can view settings but only the owner can change them.
        </Panel>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHead title="Gym" sub="Shown in WhatsApp messages and receipts" />
          <fieldset disabled={!owner} className="grid gap-4 p-5 sm:grid-cols-2">
            <Field label="Gym name">
              <input className={inputCls} value={settings.gymName} onChange={(e) => setSettings({ gymName: e.target.value })} />
            </Field>
            <Field label="Area">
              <input className={inputCls} value={settings.area} onChange={(e) => setSettings({ area: e.target.value })} />
            </Field>
            <Field label="Raast ID or account for fees" hint="Members pay here directly. GymDost never holds your money.">
              <input className={inputCls} value={settings.raastId} onChange={(e) => setSettings({ raastId: e.target.value })} />
            </Field>
            <Field label="Owner's WhatsApp" hint="Gets the evening summary">
              <input className={inputCls} defaultValue={displayPhone(settings.ownerPhone)} onBlur={(e) => {
                const n = normalisePhone(e.target.value);
                if (n) setSettings({ ownerPhone: n });
              }} />
            </Field>
            <label className="col-span-full flex items-center gap-3 text-sm">
              <input type="checkbox" className="size-4 accent-[#18252b]" checked={settings.dailySummary} onChange={(e) => setSettings({ dailySummary: e.target.checked })} />
              Send me a WhatsApp summary every evening at
              <input type="time" className="h-8 rounded-md border border-line-strong px-2" value={settings.dailySummaryTime} onChange={(e) => setSettings({ dailySummaryTime: e.target.value })} />
            </label>
          </fieldset>
        </Panel>

        <Panel>
          <PanelHead title="Plans" sub="Renewal dates follow each member's own start day" />
          <ul className="divide-y divide-line text-sm">
            {plans.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-5 py-3">
                <span>{p.name}</span>
                <span className="text-ink-2">
                  {pkr(p.price)} {p.months > 1 && `/ ${p.months} months`}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel className="mt-4 overflow-hidden">
        <PanelHead
          title="Staff and access"
          sub="Each person has their own login, so the audit trail always shows who did what."
          action={
            owner && (
              <Button size="sm" variant="dark" onClick={() => setInvite(true)}>
                <UserPlus size={15} /> Invite staff
              </Button>
            )
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr className="border-b border-line">
                <th className="px-5 py-2.5 font-medium">Name</th>
                <th className="px-2 py-2.5 font-medium">Role</th>
                <th className="px-2 py-2.5 font-medium">Can do</th>
                <th className="px-2 py-2.5 font-medium">2-step login</th>
                <th className="px-5 py-2.5 font-medium">Last active</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {staff.map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-3">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-xs text-ink-3">{displayPhone(s.phone)}</p>
                  </td>
                  <td className="px-2 py-3">{s.role}</td>
                  <td className="max-w-[300px] px-2 py-3 text-ink-2">{ROLE_RIGHTS[s.role]}</td>
                  <td className="px-2 py-3">
                    <button disabled={!owner} onClick={() => toggleTwoStep(s.id)} className="disabled:cursor-not-allowed">
                      {s.twoStep ? <Pill tone="ok"><KeyRound size={11} /> On</Pill> : <Pill tone="warn">Off</Pill>}
                    </button>
                  </td>
                  <td className="px-5 py-3 text-ink-3">{s.lastActive ? timeAgo(s.lastActive) : "Invite sent"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-4">
        <PanelHead title="Your data" action={<Pill tone="ok"><ShieldCheck size={12} /> Protected</Pill>} />
        <div className="grid gap-6 p-5 md:grid-cols-[1fr_auto]">
          <ul className="space-y-2 text-sm text-ink-2">
            <li>Your gym&apos;s data is kept separate from every other gym at the database level, not just in the app.</li>
            <li>Stored encrypted, backed up every night, with a second copy kept with a different provider.</li>
            <li>Fingerprints never leave your device. GymDost only receives a member ID and the time of each scan.</li>
            <li>You own your data. Download all of it any time, or ask us to delete it.</li>
          </ul>
          <div className="flex flex-col gap-2">
            <Button onClick={exportAll}>
              <Download size={16} /> Download everything
            </Button>
            <Button variant="ghost" onClick={resetDemo}>
              <RotateCcw size={16} /> Reset demo data
            </Button>
          </div>
        </div>
      </Panel>

      <Modal open={invite} onClose={() => setInvite(false)} title="Invite staff" width={440}>
        <div className="space-y-4">
          <Field label="Name">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="WhatsApp number" hint="They get a login link on WhatsApp">
            <input className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" />
          </Field>
          <Field label="Role" hint={ROLE_RIGHTS[srole]}>
            <select className={inputCls} value={srole} onChange={(e) => setSrole(e.target.value as Staff["role"])}>
              {(["Manager", "Receptionist", "Trainer"] as const).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button onClick={() => setInvite(false)}>Cancel</Button>
            <Button
              variant="dark"
              disabled={!name || !normalisePhone(phone)}
              onClick={() => {
                addStaff({ name, phone: normalisePhone(phone)!, role: srole });
                setInvite(false);
                setName("");
                setPhone("");
                toast({ title: `Invite sent to ${name}`, tone: "ok" });
              }}
            >
              Send invite
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
