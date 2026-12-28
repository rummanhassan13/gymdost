"use client";

import { KeyRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SupportVisit } from "@/lib/admin-types";
import { act, api } from "@/lib/api";
import { digitsOnly, displayPhone, pkr, timeAgo } from "@/lib/format";
import { ROLE_LABEL, ROLES, type Gym, type Plan, type Role, type Staff } from "@/lib/types";
import { CopyLink } from "./CopyLink";
import { usePhone } from "./phone/use-phone";
import { useCanDo, useGym, useMe } from "./session";
import { Button, Field, inputCls, Modal } from "./ui";

/* What Settings knows and does, for the page on a computer and the screens on a phone. */

/** Buttons at the end of a window: side by side at the right, or across the sheet on a phone. */
const buttons = "flex justify-end gap-2 app:pt-1 app:[&>*]:flex-1";
const tickLine = "flex items-center gap-2.5 text-sm app:min-h-11 app:gap-3 app:text-[16px]", tick = "size-4 accent-[#18252b] app:size-[22px]";

export const ROLE_RIGHTS: Record<Role, string> = {
  owner: "Everything, including totals, reversals, staff and billing",
  manager: "Members, plans, payments and totals. Can't manage staff or reverse payments",
  receptionist: "Check-ins, recording payments, screenshots. No totals, no reversals",
  trainer: "Their own clients' attendance only",
};
export function useBusy() {
  const [busy, setBusy] = useState(false);
  return [busy, async <T,>(fn: () => Promise<T | undefined>) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } }] as const;
}

/* ---------- gym profile ---------- */
export type Profile = Pick<Gym, "name" | "area" | "city" | "ownerPhone" | "raastId" | "accountTitle" | "graceDays" | "dailySummary" | "dailySummaryTime">;
const profileOf = (g: Gym): Profile => ({
  name: g.name, area: g.area, city: g.city, ownerPhone: g.ownerPhone ? displayPhone(g.ownerPhone) : "", raastId: g.raastId, accountTitle: g.accountTitle,
  graceDays: g.graceDays, dailySummary: g.dailySummary, dailySummaryTime: g.dailySummaryTime,
});
const KEYS = Object.keys(profileOf({} as Gym)) as (keyof Profile)[];
const pick = (f: Profile, keys: (keyof Profile)[]) => Object.fromEntries(keys.map((k) => [k, f[k]])) as Partial<Profile>;
/** What is typed about the gym. Each part of the screen can save, undo and check its own fields. */
export function useGymForm() {
  const gym = useGym();
  const write = useCanDo("admin");
  const saved = profileOf(gym);
  const [f, setF] = useState(saved);
  const [busy, run] = useBusy();
  const set = (p: Partial<Profile>) => setF((x) => ({ ...x, ...p }));
  const changes = (keys = KEYS) => pick(f, keys.filter((k) => f[k] !== saved[k]));
  // Another person's change shows up here, but never over what is being typed
  const key = JSON.stringify(saved), before = useRef(saved), sent = useRef<(keyof Profile)[]>([]);
  useEffect(() => {
    const now = JSON.parse(key) as Profile, was = before.current, mine = sent.current;
    before.current = now; sent.current = [];
    setF((x) => ({ ...x, ...pick(now, KEYS.filter((k) => x[k] === was[k] || mine.includes(k))) }));
  }, [key]);
  const save = (keys = KEYS) => run(() => act(async () => { await api.patch("/api/gym", changes(keys)); sent.current = [...sent.current, ...keys]; return true; }, { title: "Settings saved" }));
  return { f, set, write, busy, save, undo: (keys = KEYS) => set(pick(saved, keys)), dirty: (keys = KEYS) => Object.keys(changes(keys)).length > 0 };
}

/* ---------- plans ---------- */
const MONTHS = [1, 2, 3, 6, 12];
export function PlanModal({ plan, onClose }: { plan: Plan | "new" | null; onClose: () => void }) {
  const old = plan && plan !== "new" ? plan : null;
  const [name, setName] = useState(old?.name ?? "");
  const [price, setPrice] = useState(old ? String(old.price) : "");
  const [months, setMonths] = useState(old?.months ?? 1);
  const [active, setActive] = useState(old?.active ?? true);
  const [busy, run] = useBusy();
  if (!plan) return null;
  const amount = Number(price);
  const valid = name.trim() && /^\d+$/.test(price) && amount <= 10_000_000;
  return (
    <Modal open onClose={onClose} title={old ? `Change ${old.name}` : "Add a plan"} width={440}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const body = { name: name.trim(), price: amount, months, active };
        if (await run(() => act(() => (old ? api.patch(`/api/plans/${old.id}`, body) : api.post("/api/plans", body)), { title: old ? "Plan saved" : "Plan added" }))) onClose();
      }}>
        <Field label="Name"><input className={inputCls} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Monthly" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fee (PKR)"><input className={inputCls} inputMode="numeric" value={price} enterKeyHint="done" onChange={(e) => setPrice(digitsOnly(e.target.value))} /></Field>
          <Field label="Covers">
            <select className={inputCls} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {[...new Set([...MONTHS, months])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 1 ? "1 month" : `${m} months`}</option>)}
            </select>
          </Field>
        </div>
        {old && old.price !== amount && valid && <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due app:rounded-[14px] app:px-4 app:py-3 app:text-[15px]">Members on this plan pay {pkr(amount)} from their next fee, unless they have their own price. Payments already recorded don&apos;t change.</p>}
        {old && <label className={tickLine}><input type="checkbox" className={tick} checked={active} onChange={(e) => setActive(e.target.checked)} /> New members can join on this plan</label>}
        <div className={buttons}><Button type="button" onClick={onClose}>Cancel</Button><Button variant="dark" type="submit" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</Button></div>
      </form>
    </Modal>
  );
}
/* ---------- staff ---------- */
export interface MadeLink { url: string; name: string; phone: string | null; kind: "invite" | "password" }
export function LinkModal({ link, onClose }: { link: MadeLink | null; onClose: () => void }) {
  const gym = useGym();
  if (!link) return null;
  const invite = link.kind === "invite";
  return (
    <Modal open onClose={onClose} title={invite ? `Invitation for ${link.name}` : `New password link for ${link.name}`} width={460}>
      <div className="space-y-4">
        <p className="text-sm text-ink-2">{invite ? `Send this link to ${link.name}. They choose a password and they're in. It works once, for 3 days.` : `Send this link to ${link.name} only. Whoever opens it can set the password. It works once, for 24 hours.`} We don&apos;t send it for you.</p>
        <CopyLink url={link.url} phone={link.phone} message={invite ? `Assalam o Alaikum ${link.name}, you're invited to ${gym.name} on Nafaro. Open this link to choose your password:` : `Assalam o Alaikum ${link.name}, open this link to set a new Nafaro password for ${gym.name}:`} />
        <div className={buttons}><Button onClick={onClose}>Done</Button></div>
      </div>
    </Modal>
  );
}
export function InviteModal({ open, onClose, onLink }: { open: boolean; onClose: () => void; onLink: (l: MadeLink) => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("receptionist");
  const [busy, run] = useBusy();
  return (
    <Modal open={open} onClose={onClose} title="Invite staff" width={440}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault();
        const r = await run(() => act(() => api.post<{ url: string }>("/api/staff", { name, phone, email, role })));
        if (!r) return;
        onLink({ url: r.url, name, phone: phone.trim() ? `92${phone.replace(/\D/g, "").slice(-10)}` : null, kind: "invite" });
        setName(""); setPhone(""); setEmail(""); setRole("receptionist"); onClose();
      }}>
        <Field label="Name"><input className={inputCls} autoComplete="off" autoCapitalize="words" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Mobile number" hint="They sign in with this."><input className={inputCls} inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" /></Field>
        <Field label="Email (optional)" hint="Lets them reset a forgotten password themselves."><input type="email" autoComplete="off" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Role" hint={ROLE_RIGHTS[role]}><select className={inputCls} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        {role === "owner" && <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due app:rounded-[14px] app:px-4 app:py-3 app:text-[15px]">Another owner can change where fees are paid, reverse payments and remove staff.</p>}
        <div className={buttons}><Button type="button" onClick={onClose}>Cancel</Button><Button variant="dark" type="submit" disabled={busy || name.trim().length < 2 || !(phone.trim() || email.trim())}>{busy ? "One moment…" : "Make the invitation"}</Button></div>
      </form>
    </Modal>
  );
}
export function StaffModal({ person: s, onClose, onLink }: { person: Staff | null; onClose: () => void; onLink: (l: MadeLink) => void }) {
  const me = useMe();
  const [role, setRole] = useState<Role>(s?.role ?? "receptionist");
  const [busy, run] = useBusy();
  const phone = usePhone(), [sure, setSure] = useState(false);
  if (!s) return null;
  const switchOff = () => patch({ active: false }, `${s.name} can't sign in to this gym any more`);
  const self = s.userId === me.user.id;
  const patch = async (b: object, title: string) => { if (await run(() => act(() => api.patch(`/api/staff/${s.id}`, b), { title }))) onClose(); };
  const link = async (resetTwoStep: boolean) => {
    const r = await run(() => act(() => api.post<{ url: string }>(`/api/staff/${s.id}/link`, { resetTwoStep })));
    if (r) { onLink({ url: r.url, name: s.name, phone: s.phone, kind: s.joined ? "password" : "invite" }); onClose(); }
  };
  if (sure) return (
    <Modal open onClose={onClose} title={`Switch off access for ${s.name}?`} width={440}>
      <p className="text-[15px] leading-snug text-ink-2">They can&apos;t sign in to this gym until you switch it back on. What they recorded stays.</p>
      <div className={`mt-5 ${buttons}`}><Button onClick={() => setSure(false)}>Go back</Button><Button variant="danger" disabled={busy} onClick={switchOff}>Switch off access</Button></div>
    </Modal>
  );
  return (
    <Modal open onClose={onClose} title={s.name} width={440}>
      <div className="space-y-5">
        {phone && <p className="text-[15px] leading-relaxed text-ink-2 [overflow-wrap:anywhere]">{[s.phone && displayPhone(s.phone), s.email].filter(Boolean).join(" · ")}{s.lastActive && <span className="block text-ink-3">Last active {timeAgo(s.lastActive)}</span>}</p>}
        <Field label="Role" hint={ROLE_RIGHTS[role]}>
          <div className="flex gap-2">
            <select aria-label="Role" className={inputCls} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            <Button variant="dark" disabled={busy || role === s.role} onClick={() => patch({ role }, `${s.name} is now ${ROLE_LABEL[role].toLowerCase()}`)}>Change</Button>
          </div>
        </Field>
        <div className="space-y-2 border-t border-line pt-4">
          {!s.joined && <Button className="w-full" disabled={busy} onClick={() => link(false)}>Make a new invitation link</Button>}
          {s.joined && s.active && !self && s.role !== "owner" && <Button className="w-full" disabled={busy} onClick={() => link(false)}><KeyRound size={15} /> New password link</Button>}
          {s.joined && s.active && !self && s.role !== "owner" && s.twoStep && <Button className="w-full app:h-auto app:min-h-12 app:whitespace-normal app:py-2.5 app:leading-snug" disabled={busy} onClick={() => link(true)}>Lost phone: new password and turn off 2-step login</Button>}
          {s.joined && !self && (s.active
            ? <Button variant="danger" className="w-full" disabled={busy} onClick={phone ? () => setSure(true) : switchOff}>Switch off access</Button>
            : <Button className="w-full" disabled={busy} onClick={() => patch({ active: true }, `${s.name} can sign in again`)}>Switch access back on</Button>)}
          {self && <p className="text-sm text-ink-3">Change your own password and 2-step login under My account.</p>}
          {!self && s.role === "owner" && s.joined && <p className="text-sm text-ink-3">Owners reset their own password from the sign-in page.</p>}
        </div>
      </div>
    </Modal>
  );
}

export const EXPORTS = [["members", "Members"], ["payments", "Payments"], ["checkins", "Check-ins"], ["audit", "Who did what"]] as const;
/** Whether somebody from Nafaro can look inside right now. */
export const visitOpen = (v: SupportVisit) => !v.endedAt && new Date(v.expiresAt) > new Date();
