"use client";

import { Download, KeyRound, Pencil, Plus, ShieldCheck, UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { CopyLink } from "@/components/CopyLink";
import { useCan, useCanWrite, useGym, useMe } from "@/components/session";
import { Button, cx, Empty, Field, inputCls, Modal, PageHead, Panel, PanelHead, Pill } from "@/components/ui";
import type { SupportVisit } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, pkr, timeAgo } from "@/lib/format";
import { ROLE_LABEL, ROLES, type Gym, type Plan, type Role, type Staff } from "@/lib/types";

const ROLE_RIGHTS: Record<Role, string> = {
  owner: "Everything, including totals, reversals, staff and billing",
  manager: "Members, plans, payments and totals. Can't manage staff or reverse payments",
  receptionist: "Check-ins, recording payments, screenshots. No totals, no reversals",
  trainer: "Their own clients' attendance only",
};
const Loading = () => <p className="p-8 text-center text-sm text-ink-3" role="status">Loading…</p>;
function useBusy() {
  const [busy, setBusy] = useState(false);
  return [busy, async <T,>(fn: () => Promise<T | undefined>) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } }] as const;
}

/* ---------- gym profile ---------- */
type Profile = Pick<Gym, "name" | "area" | "city" | "ownerPhone" | "raastId" | "accountTitle" | "graceDays" | "dailySummary" | "dailySummaryTime">;
const profileOf = (g: Gym): Profile => ({
  name: g.name, area: g.area, city: g.city, ownerPhone: g.ownerPhone ? displayPhone(g.ownerPhone) : "", raastId: g.raastId, accountTitle: g.accountTitle,
  graceDays: g.graceDays, dailySummary: g.dailySummary, dailySummaryTime: g.dailySummaryTime,
});
function GymPanel() {
  const gym = useGym();
  const write = useCanWrite() && useCan("admin");
  const saved = profileOf(gym);
  const [f, setF] = useState(saved);
  const [busy, run] = useBusy();
  const changed = Object.fromEntries((Object.keys(f) as (keyof Profile)[]).filter((k) => f[k] !== saved[k]).map((k) => [k, f[k]]));
  const dirty = Object.keys(changed).length > 0;
  const set = (p: Partial<Profile>) => setF((x) => ({ ...x, ...p }));
  // Another person's change shows up here, but never over what is being typed
  const key = JSON.stringify(saved);
  useEffect(() => { setF(JSON.parse(key)); }, [key]);
  const save = (e: FormEvent) => { e.preventDefault(); void run(() => act(() => api.patch("/api/gym", changed), { title: "Settings saved" })); };
  return (
    <Panel>
      <PanelHead title="Gym" sub="Shown in messages to members and on receipts" />
      <form onSubmit={save}>
        <fieldset disabled={!write || busy} className="grid gap-4 p-5 sm:grid-cols-2">
          <Field label="Gym name"><input className={inputCls} value={f.name} required minLength={2} maxLength={80} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Owner's mobile"><input className={inputCls} inputMode="tel" value={f.ownerPhone ?? ""} onChange={(e) => set({ ownerPhone: e.target.value })} placeholder="0300 1234567" /></Field>
          <Field label="Area"><input className={inputCls} value={f.area} maxLength={80} onChange={(e) => set({ area: e.target.value })} /></Field>
          <Field label="City"><input className={inputCls} value={f.city} maxLength={60} onChange={(e) => set({ city: e.target.value })} /></Field>
          <Field label="Raast ID or account for fees" hint="Members pay here directly. GymDost never holds your money."><input className={inputCls} value={f.raastId} maxLength={60} onChange={(e) => set({ raastId: e.target.value })} /></Field>
          <Field label="Account title" hint="The name members see before they send money."><input className={inputCls} value={f.accountTitle} maxLength={80} onChange={(e) => set({ accountTitle: e.target.value })} /></Field>
          <Field label="Grace days" hint="How long the door stays open after a fee is due. 0 to 30.">
            <input type="number" min={0} max={30} className={inputCls} value={f.graceDays} onChange={(e) => set({ graceDays: Math.max(0, Math.min(30, Math.trunc(Number(e.target.value)) || 0)) })} />
          </Field>
          <label className="col-span-full flex flex-wrap items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-[#18252b]" checked={f.dailySummary} onChange={(e) => set({ dailySummary: e.target.checked })} />
            Make an evening summary of the day at
            <input type="time" aria-label="Summary time" className="h-8 rounded-md border border-line-strong px-2" value={f.dailySummaryTime} required onChange={(e) => set({ dailySummaryTime: e.target.value })} />
          </label>
          {write && (
            <div className="col-span-full flex items-center justify-end gap-2">
              {dirty && <Button type="button" variant="ghost" onClick={() => setF(saved)}>Undo</Button>}
              <Button variant="dark" type="submit" disabled={!dirty}>{busy ? "Saving…" : "Save"}</Button>
            </div>
          )}
        </fieldset>
      </form>
    </Panel>
  );
}

/* ---------- plans ---------- */
const MONTHS = [1, 2, 3, 6, 12];
function PlanModal({ plan, onClose }: { plan: Plan | "new" | null; onClose: () => void }) {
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
          <Field label="Fee (PKR)"><input className={inputCls} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label="Covers">
            <select className={inputCls} value={months} onChange={(e) => setMonths(Number(e.target.value))}>
              {[...new Set([...MONTHS, months])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 1 ? "1 month" : `${m} months`}</option>)}
            </select>
          </Field>
        </div>
        {old && old.price !== amount && valid && <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">Members on this plan pay {pkr(amount)} from their next fee, unless they have their own price. Payments already recorded don&apos;t change.</p>}
        {old && <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-[#18252b]" checked={active} onChange={(e) => setActive(e.target.checked)} /> New members can join on this plan</label>}
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="dark" type="submit" disabled={!valid || busy}>{busy ? "Saving…" : "Save"}</Button></div>
      </form>
    </Modal>
  );
}
function PlansPanel() {
  const { data: plans, error } = useApi<Plan[]>("/api/plans");
  const write = useCanWrite() && useCan("plans");
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  return (
    <Panel>
      <PanelHead title="Plans" sub="Renewal dates follow each member's own start day" action={write && <Button size="sm" variant="dark" onClick={() => setEdit("new")}><Plus size={15} /> Add</Button>} />
      {error ? <Empty title={error.message} /> : !plans ? <Loading /> : plans.length === 0 ? <Empty title="No plans yet" body="Add one so you can add members." /> : (
        <ul className="divide-y divide-line text-sm">
          {plans.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className={cx(!p.active && "text-ink-3")}>{p.name} {!p.active && <Pill>Not offered</Pill>}{p.members !== undefined && <span className="block text-xs text-ink-3">{p.members} {p.members === 1 ? "member" : "members"}</span>}</span>
              <span className="flex items-center gap-2 text-ink-2">
                {pkr(p.price)} {p.months > 1 && `/ ${p.months} months`}
                {write && <button onClick={() => setEdit(p)} aria-label={`Change ${p.name}`} className="rounded-lg p-1.5 text-ink-3 hover:bg-chalk hover:text-ink"><Pencil size={15} /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
      <PlanModal key={edit === "new" ? "new" : edit?.id ?? "none"} plan={edit} onClose={() => setEdit(null)} />
    </Panel>
  );
}

/* ---------- staff ---------- */
interface MadeLink { url: string; name: string; phone: string | null; kind: "invite" | "password" }
function LinkModal({ link, onClose }: { link: MadeLink | null; onClose: () => void }) {
  const gym = useGym();
  if (!link) return null;
  const invite = link.kind === "invite";
  return (
    <Modal open onClose={onClose} title={invite ? `Invitation for ${link.name}` : `New password link for ${link.name}`} width={460}>
      <div className="space-y-4">
        <p className="text-sm text-ink-2">{invite ? `Send this link to ${link.name}. They choose a password and they're in. It works once, for 3 days.` : `Send this link to ${link.name} only. Whoever opens it can set the password. It works once, for 24 hours.`} We don&apos;t send it for you.</p>
        <CopyLink url={link.url} phone={link.phone} message={invite ? `Assalam o Alaikum ${link.name}, you're invited to ${gym.name} on GymDost. Open this link to choose your password:` : `Assalam o Alaikum ${link.name}, open this link to set a new GymDost password for ${gym.name}:`} />
        <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
      </div>
    </Modal>
  );
}
function InviteModal({ open, onClose, onLink }: { open: boolean; onClose: () => void; onLink: (l: MadeLink) => void }) {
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
        <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Mobile number" hint="They sign in with this."><input className={inputCls} inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0300 1234567" /></Field>
        <Field label="Email (optional)" hint="Lets them reset a forgotten password themselves."><input type="email" className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Role" hint={ROLE_RIGHTS[role]}><select className={inputCls} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
        {role === "owner" && <p className="rounded-[10px] bg-due-soft px-3 py-2 text-sm text-due">Another owner can change where fees are paid, reverse payments and remove staff.</p>}
        <div className="flex justify-end gap-2"><Button type="button" onClick={onClose}>Cancel</Button><Button variant="dark" type="submit" disabled={busy || name.trim().length < 2 || !(phone.trim() || email.trim())}>{busy ? "One moment…" : "Make the invitation"}</Button></div>
      </form>
    </Modal>
  );
}
function StaffModal({ person: s, onClose, onLink }: { person: Staff | null; onClose: () => void; onLink: (l: MadeLink) => void }) {
  const me = useMe();
  const [role, setRole] = useState<Role>(s?.role ?? "receptionist");
  const [busy, run] = useBusy();
  if (!s) return null;
  const self = s.userId === me.user.id;
  const patch = async (b: object, title: string) => { if (await run(() => act(() => api.patch(`/api/staff/${s.id}`, b), { title }))) onClose(); };
  const link = async (resetTwoStep: boolean) => {
    const r = await run(() => act(() => api.post<{ url: string }>(`/api/staff/${s.id}/link`, { resetTwoStep })));
    if (r) { onLink({ url: r.url, name: s.name, phone: s.phone, kind: s.joined ? "password" : "invite" }); onClose(); }
  };
  return (
    <Modal open onClose={onClose} title={s.name} width={440}>
      <div className="space-y-5">
        <Field label="Role" hint={ROLE_RIGHTS[role]}>
          <div className="flex gap-2">
            <select aria-label="Role" className={inputCls} value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
            <Button variant="dark" disabled={busy || role === s.role} onClick={() => patch({ role }, `${s.name} is now ${ROLE_LABEL[role].toLowerCase()}`)}>Change</Button>
          </div>
        </Field>
        <div className="space-y-2 border-t border-line pt-4">
          {!s.joined && <Button className="w-full" disabled={busy} onClick={() => link(false)}>Make a new invitation link</Button>}
          {s.joined && s.active && !self && s.role !== "owner" && <Button className="w-full" disabled={busy} onClick={() => link(false)}><KeyRound size={15} /> New password link</Button>}
          {s.joined && s.active && !self && s.role !== "owner" && s.twoStep && <Button className="w-full" disabled={busy} onClick={() => link(true)}>Lost phone: new password and turn off 2-step login</Button>}
          {s.joined && !self && (s.active
            ? <Button variant="danger" className="w-full" disabled={busy} onClick={() => patch({ active: false }, `${s.name} can't sign in to this gym any more`)}>Switch off access</Button>
            : <Button className="w-full" disabled={busy} onClick={() => patch({ active: true }, `${s.name} can sign in again`)}>Switch access back on</Button>)}
          {self && <p className="text-sm text-ink-3">Change your own password and 2-step login under My account.</p>}
          {!self && s.role === "owner" && s.joined && <p className="text-sm text-ink-3">Owners reset their own password from the sign-in page.</p>}
        </div>
      </div>
    </Modal>
  );
}
function StaffPanel() {
  const write = useCanWrite() && useCan("admin");
  const { data: staff, error } = useApi<Staff[]>("/api/staff");
  const [invite, setInvite] = useState(false);
  const [open, setOpen] = useState<Staff | null>(null);
  const [link, setLink] = useState<MadeLink | null>(null);
  return (
    <Panel className="mt-4 overflow-hidden">
      <PanelHead title="Staff and access" sub="Each person has their own login, so the record always shows who did what." action={write && <Button size="sm" variant="dark" onClick={() => setInvite(true)}><UserPlus size={15} /> Invite staff</Button>} />
      {error ? <Empty title={error.message} /> : !staff ? <Loading /> : (
        <ul className="divide-y divide-line text-sm">
          {staff.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
              <div className="min-w-[180px] flex-1">
                <p className={cx("font-medium", !s.active && "text-ink-3")}>{s.name}</p>
                <p className="text-xs text-ink-3">{[s.phone && displayPhone(s.phone), s.email].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="min-w-[200px] flex-[1.4]"><p>{ROLE_LABEL[s.role]}</p><p className="text-xs text-ink-3">{ROLE_RIGHTS[s.role]}</p></div>
              {s.joined === false ? <Pill tone="warn">Hasn&apos;t opened the invitation</Pill> : !s.active ? <Pill tone="bad">Access off</Pill> : s.twoStep !== undefined && (s.twoStep ? <Pill tone="ok"><KeyRound size={11} /> 2-step on</Pill> : <Pill>2-step off</Pill>)}
              <span className="w-[90px] text-right text-xs text-ink-3">{s.lastActive ? timeAgo(s.lastActive) : ""}</span>
              {write && <Button size="sm" onClick={() => setOpen(s)} aria-label={`Manage ${s.name}`}>Manage</Button>}
            </li>
          ))}
        </ul>
      )}
      <InviteModal open={invite} onClose={() => setInvite(false)} onLink={setLink} />
      <StaffModal key={open?.id ?? "none"} person={open} onClose={() => setOpen(null)} onLink={setLink} />
      <LinkModal link={link} onClose={() => setLink(null)} />
    </Panel>
  );
}

/* ---------- support visits and data ---------- */
function VisitsPanel() {
  const { data: visits } = useApi<SupportVisit[]>("/api/support-visits");
  const [busy, run] = useBusy();
  const live = (v: SupportVisit) => !v.endedAt && new Date(v.expiresAt) > new Date();
  return (
    <Panel className="mt-4">
      <PanelHead title="Visits by GymDost support" sub="Our team can look inside your gym to help you, for an hour at a time, with a reason. They can't change anything." />
      {!visits ? <Loading /> : visits.length === 0 ? <p className="px-5 py-4 text-sm text-ink-3">Nobody from GymDost has looked inside your gym.</p> : (
        <ul className="divide-y divide-line text-sm">
          {visits.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <span className="min-w-[200px] flex-1">{v.reason}<span className="block text-xs text-ink-3">{v.adminName} · {fmtDateTime(v.startedAt)}</span></span>
              {live(v) ? <><Pill tone="warn">Open now</Pill><Button size="sm" disabled={busy} onClick={() => run(() => act(() => api.post(`/api/support-visits/${v.id}/end`), { title: "Visit ended" }))}>End visit</Button></> : <Pill>Over</Pill>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
const EXPORTS = [["members", "Members"], ["payments", "Payments"], ["checkins", "Check-ins"], ["audit", "Who did what"]] as const;
function DataPanel() {
  const mayExport = useCan("totals"); // support visits can look, not download
  return (
    <Panel className="mt-4">
      <PanelHead title="Your data" action={<Pill tone="ok"><ShieldCheck size={12} /> Yours to take</Pill>} />
      <div className="grid gap-6 p-5 md:grid-cols-[1fr_auto]">
        <ul className="space-y-2 text-sm text-ink-2">
          <li>Your gym&apos;s records are kept separate from every other gym inside the database, not only in the app.</li>
          <li>Fingerprints stay on your machine. GymDost only receives a member number and the time of each scan.</li>
          <li>You own your data. Download it any time, or ask us to delete it.</li>
        </ul>
        {mayExport && <div className="grid grid-cols-2 gap-2 md:grid-cols-1">
          {EXPORTS.map(([k, label]) => <a key={k} href={`/api/export/${k}`} download className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-paper px-4 text-sm font-medium hover:bg-chalk"><Download size={16} /> {label}</a>)}
        </div>}
      </div>
    </Panel>
  );
}

export default function SettingsPage() {
  const { role } = useMe();
  // Managers look after plans. Everything else here is the owner's.
  if (role === "manager") return <><PageHead title="Settings" sub="Plans and fees. The owner looks after everything else." /><PlansPanel /></>;
  return (
    <>
      <PageHead title="Settings" sub="Gym details, plans, staff access and your data." />
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start"><GymPanel /><PlansPanel /></div>
      <StaffPanel />
      {role === "owner" && <VisitsPanel />}
      <DataPanel />
    </>
  );
}
