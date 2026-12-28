"use client";
import { BellRing, Building2, Database, DoorOpen, Download, Plus, ReceiptText, ShieldCheck, Tags, UserPlus, Users, Wallet } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { useCan, useCanDo, useGym, useMe } from "@/components/session";
import { EXPORTS, InviteModal, LinkModal, PlanModal, ROLE_RIGHTS, StaffModal, useBusy, useGymForm, visitOpen, type MadeLink, type Profile } from "@/components/settings";
import { Avatar, Button, cx, Field, inputCls } from "@/components/ui";
import { useSchedule } from "@/components/whatsapp";
import type { SupportVisit } from "@/lib/admin-types";
import { act, api, useApi } from "@/lib/api";
import { displayPhone, fmtDateTime, num, pkr, timeAgo } from "@/lib/format";
import { ROLE_LABEL, ROLES, type Plan, type Staff } from "@/lib/types";
import { Part, PickRow, ToggleRow } from "../form";
import { AppHeader, Group, IconTile, Nothing, Row, Waiting } from "../kit";
import { usePart } from "../use-part";
import { SchedulePart } from "./Schedule";

type Form = ReturnType<typeof useGymForm>;
const Say = ({ children }: { children: ReactNode }) => <p className="mb-4 px-1 text-[15px] leading-snug text-ink-2">{children}</p>;
const Unsaved = () => <span className="flex items-center gap-1.5 text-ink-2"><span aria-hidden className="size-2 rounded-full bg-marigold" />Not saved yet</span>;
const card = "space-y-5 rounded-[18px] bg-paper p-4";
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/* ---------- the gym's own details, in three short forms ---------- */

const GYM: (keyof Profile)[] = ["name", "ownerPhone", "area", "city"], FEES: (keyof Profile)[] = ["raastId", "accountTitle"], DOOR: (keyof Profile)[] = ["graceDays", "dailySummary", "dailySummaryTime"];
/** A form over some of the gym's fields. What is typed stays if you go back without saving. */
function FormPart({ form: { write, busy, dirty, save, undo }, fields, title, onClose, children }: { form: Form; fields: (keyof Profile)[]; title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  const foot = write && (dirty(fields) || busy) ? (
    <div className="flex gap-2">
      <Button className="flex-1" disabled={busy} onClick={() => undo(fields)}>Undo</Button>
      <Button variant="dark" type="submit" form={id} className="flex-[2]" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </div>
  ) : undefined;
  return (
    <Part title={title} onClose={onClose} foot={foot}>
      <form id={id} onSubmit={(e) => { e.preventDefault(); if (dirty(fields)) void save(fields); }}>
        <fieldset disabled={!write || busy} className="min-w-0">{children}</fieldset>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
      {!write && <p className="mt-4 px-1 text-[14px] leading-snug text-ink-3">You can look at these but not change them.</p>}
    </Part>
  );
}
function GymPart({ form, onClose }: { form: Form; onClose: () => void }) {
  const { f, set } = form;
  return (
    <FormPart form={form} fields={GYM} title="Gym details" onClose={onClose}>
      <Say>Shown in messages to members and on receipts.</Say>
      <div className={card}>
        <Field label="Gym name"><input className={inputCls} value={f.name} required minLength={2} maxLength={80} autoComplete="off" enterKeyHint="next" onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Owner's mobile" hint="The evening summary goes here."><input className={inputCls} inputMode="tel" autoComplete="tel" value={f.ownerPhone ?? ""} onChange={(e) => set({ ownerPhone: e.target.value })} placeholder="0300 1234567" /></Field>
        <Field label="Area"><input className={inputCls} value={f.area} maxLength={80} autoComplete="off" onChange={(e) => set({ area: e.target.value })} /></Field>
        <Field label="City"><input className={inputCls} value={f.city} maxLength={60} autoComplete="off" onChange={(e) => set({ city: e.target.value })} /></Field>
      </div>
    </FormPart>
  );
}
function FeesPart({ form, onClose }: { form: Form; onClose: () => void }) {
  const { f, set } = form;
  return (
    <FormPart form={form} fields={FEES} title="Where members pay" onClose={onClose}>
      <Say>This goes into every fee message, so members know where to send the money.</Say>
      <div className={card}>
        <Field label="Raast ID or account for fees" hint="Members pay here directly. Nafaro never holds your money."><input className={inputCls} value={f.raastId} maxLength={60} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => set({ raastId: e.target.value })} /></Field>
        <Field label="Account title" hint="The name members see before they send money."><input className={inputCls} value={f.accountTitle} maxLength={80} autoComplete="off" autoCapitalize="words" onChange={(e) => set({ accountTitle: e.target.value })} /></Field>
      </div>
    </FormPart>
  );
}
function DoorPart({ form, onClose }: { form: Form; onClose: () => void }) {
  const { f, set, write, busy } = form, off = !write || busy;
  return (
    <FormPart form={form} fields={DOOR} title="Door and evening summary" onClose={onClose}>
      <Group title="Door">
        <PickRow label="Grace days" sub="How long the door stays open after a fee is due" value={f.graceDays} shown={days(f.graceDays)} disabled={off} onChange={(v) => set({ graceDays: Number(v) })}>{Array.from({ length: 31 }, (_, n) => <option key={n} value={n}>{days(n)}</option>)}</PickRow>
      </Group>
      <Group title="Evening summary">
        <ToggleRow title="Make a summary of the day" sub="For the owner, ready to send to their own phone" checked={f.dailySummary} disabled={off} onChange={(v) => set({ dailySummary: v })} />
        <label className="flex min-h-[64px] items-center gap-3 px-4 py-2">
          <span className="min-w-0 flex-1 text-[16px] font-medium">Ready at</span>
          <input type="time" aria-label="Summary time" className={cx(inputCls, "!w-auto")} value={f.dailySummaryTime} required onChange={(e) => set({ dailySummaryTime: e.target.value })} />
        </label>
      </Group>
    </FormPart>
  );
}

/* ---------- plans ---------- */

function Plans() {
  const { data: plans, error, reload } = useApi<Plan[]>("/api/plans");
  const write = useCanDo("plans");
  const [edit, setEdit] = useState<Plan | "new" | null>(null);
  return (
    <>
      <Say>Renewal dates follow each member&apos;s own start day.</Say>
      {error && !plans ? <Nothing title="The plans couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : !plans ? <Waiting rows={3} /> : plans.length === 0 ? <Nothing title="No plans yet" body="Add one so you can add members." /> : (
        <Group>
          {plans.map((p) => (
            <Row key={p.id} label={write ? `Change ${p.name}` : undefined} onClick={write ? () => setEdit(p) : undefined} title={<bdi className={cx(!p.active && "text-ink-3")}>{p.name}</bdi>}
              sub={[p.months === 1 ? "Each month" : `Every ${p.months} months`, p.members !== undefined && `${num(p.members)} ${p.members === 1 ? "member" : "members"}`, !p.active && "not offered"].filter(Boolean).join(" · ")}
              trail={<span className="num text-[16px] font-semibold">{pkr(p.price)}</span>} />
          ))}
        </Group>
      )}
      {write && plans && <Button variant="dark" size="lg" className="w-full" onClick={() => setEdit("new")}><Plus size={20} aria-hidden /> Add a plan</Button>}
      <PlanModal key={edit === "new" ? "new" : edit?.id ?? "none"} plan={edit} onClose={() => setEdit(null)} />
    </>
  );
}

/* ---------- staff ---------- */

const standing = (s: Staff) => s.joined === false ? { text: "Hasn't opened the invitation", cls: "text-due" } : !s.active ? { text: "Access off", cls: "text-overdue" } : s.twoStep === undefined ? null : s.twoStep ? { text: "2-step login on", cls: "text-paid" } : { text: "2-step login off", cls: "text-ink-3" };
function StaffPart({ onClose }: { onClose: () => void }) {
  const write = useCanDo("admin");
  const { data: staff, error, reload } = useApi<Staff[]>("/api/staff");
  const [invite, setInvite] = useState(false);
  const [open, setOpen] = useState<Staff | null>(null);
  const [link, setLink] = useState<MadeLink | null>(null);
  return (
    <Part title="Staff and access" onClose={onClose}>
      <Say>Each person has their own login, so the record always shows who did what.</Say>
      {error && !staff ? <Nothing title="The staff couldn't be loaded" body={error.message} action={<Button variant="dark" onClick={() => reload()}>Try again</Button>} /> : !staff ? <Waiting rows={4} /> : (
        <Group>
          {staff.map((s) => {
            const now = standing(s);
            return (
              <Row key={s.id} label={write ? `Manage ${s.name}` : undefined} onClick={write ? () => setOpen(s) : undefined} lead={<Avatar name={s.name} size={42} />} title={<bdi className={cx(!s.active && "text-ink-3")}>{s.name}</bdi>}
                sub={<><span className="block">{ROLE_LABEL[s.role]}{s.lastActive && ` · active ${timeAgo(s.lastActive)}`}</span>{!write && <span className="block [overflow-wrap:anywhere]">{[s.phone && displayPhone(s.phone), s.email].filter(Boolean).join(" · ")}</span>}{now && <span className={cx("block font-medium", now.cls)}>{now.text}</span>}</>} />
            );
          })}
        </Group>
      )}
      {write && staff && <Button variant="dark" size="lg" className="mb-7 w-full" onClick={() => setInvite(true)}><UserPlus size={20} aria-hidden /> Invite staff</Button>}
      <Group title="What each role can do">{ROLES.map((r) => <div key={r} className="px-4 py-3"><p className="text-[16px] font-medium">{ROLE_LABEL[r]}</p><p className="mt-0.5 text-[14px] leading-snug text-ink-3">{ROLE_RIGHTS[r]}</p></div>)}</Group>
      <InviteModal open={invite} onClose={() => setInvite(false)} onLink={setLink} />
      <StaffModal key={open?.id ?? "none"} person={open} onClose={() => setOpen(null)} onLink={setLink} />
      <LinkModal link={link} onClose={() => setLink(null)} />
    </Part>
  );
}

/* ---------- support visits and data ---------- */

function VisitsPart({ visits, onClose }: { visits?: SupportVisit[]; onClose: () => void }) {
  const [busy, run] = useBusy();
  return (
    <Part title="Visits by Nafaro support" onClose={onClose}>
      <Say>Our team can look inside your gym to help you, for an hour at a time, with a reason. They can&apos;t change anything.</Say>
      {!visits ? <Waiting rows={2} /> : visits.length === 0 ? <Nothing title="No visits" body="Nobody from Nafaro has looked inside your gym." /> : (
        <Group>
          {visits.map((v) => (
            <div key={v.id} className="px-4 py-3.5">
              <p className="text-[16px] font-medium leading-snug [overflow-wrap:anywhere]">{v.reason}</p>
              <p className="mt-0.5 text-[14px] leading-snug text-ink-3">{v.adminName} · {fmtDateTime(v.startedAt)} · {visitOpen(v) ? <span className="font-medium text-due">Open now</span> : "Over"}</p>
              {visitOpen(v) && <Button className="mt-3 w-full" disabled={busy} onClick={() => run(() => act(() => api.post(`/api/support-visits/${v.id}/end`), { title: "Visit ended" }))}>End visit</Button>}
            </div>
          ))}
        </Group>
      )}
    </Part>
  );
}
function DataPart({ onClose }: { onClose: () => void }) {
  const mayExport = useCan("totals"); // support visits can look, not download
  return (
    <Part title="Your data" onClose={onClose}>
      {mayExport && (
        <>
          <Say>You own your data. Download it any time, or ask us to delete it.</Say>
          <Group title="Download">
            {EXPORTS.map(([k, label]) => <a key={k} href={`/api/export/${k}`} download className="flex min-h-[60px] items-center gap-3 px-4 text-[16px] font-medium active:bg-chalk"><Download size={20} aria-hidden className="shrink-0 text-ink-3" /><span className="flex-1">{label}</span><span className="text-[14px] font-normal text-ink-3">CSV file</span></a>)}
          </Group>
        </>
      )}
      <ul className="space-y-4 rounded-[18px] bg-paper p-5 text-[15px] leading-relaxed text-ink-2">
        <li className="flex gap-3"><ShieldCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-paid" />Your gym&apos;s records are kept separate from every other gym inside the database, not only in the app.</li>
        <li className="flex gap-3"><ShieldCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-paid" />Fingerprints stay on your machine. Nafaro only receives a member number and the time of each scan.</li>
        {!mayExport && <li className="flex gap-3"><ShieldCheck size={20} aria-hidden className="mt-0.5 shrink-0 text-paid" />The owner can download it any time, or ask us to delete it.</li>}
      </ul>
    </Part>
  );
}

/* ---------- the screen ---------- */

/** Managers look after plans. Everything else here is the owner's. */
export const SettingsPhone = () => (useMe().role === "manager" ? <><AppHeader title="Settings" sub="Plans and fees. The owner looks after everything else." /><Plans /></> : <Sections />);

function Sections() {
  const { role } = useMe(), gym = useGym(), { part, open, close } = usePart();
  const form = useGymForm(), schedule = useSchedule();
  const { data: plans } = useApi<Plan[]>("/api/plans"), { data: staff } = useApi<Staff[]>("/api/staff");
  const { data: visits } = useApi<SupportVisit[]>(role === "owner" ? "/api/support-visits" : null);
  const sub = (fields: (keyof Profile)[], text: ReactNode) => (form.dirty(fields) ? <Unsaved /> : text);
  const offered = plans?.filter((p) => p.active).length ?? 0;
  return (
    <>
      <AppHeader title="Settings" />
      <Group title="Your gym">
        <Row onClick={() => open("gym")} lead={<IconTile><Building2 size={20} /></IconTile>} title="Gym details" sub={sub(GYM, <bdi>{[gym.name, gym.city].filter(Boolean).join(", ")}</bdi>)} />
        <Row onClick={() => open("fees")} lead={<IconTile tone={gym.raastId ? "soft" : "yellow"}><Wallet size={20} /></IconTile>} title="Where members pay" sub={sub(FEES, gym.raastId ? <span className="[overflow-wrap:anywhere]">{gym.raastId}</span> : <span className="font-medium text-due">Add your Raast ID</span>)} />
        <Row onClick={() => open("plans")} lead={<IconTile><Tags size={20} /></IconTile>} title="Plans and prices" sub={!plans ? "What members can join on" : offered ? `${offered} ${offered === 1 ? "plan" : "plans"} members can join on` : <span className="font-medium text-due">Add your first plan</span>} />
        <Row onClick={() => open("staff")} lead={<IconTile><Users size={20} /></IconTile>} title="Staff and access" sub={staff ? `${staff.length} ${staff.length === 1 ? "person" : "people"}` : "Who can sign in"} />
      </Group>
      <Group title="Every day">
        <Row onClick={() => open("reminders")} lead={<IconTile><BellRing size={20} /></IconTile>} title="Reminders and messages" sub={schedule.summary} />
        <Row onClick={() => open("door")} lead={<IconTile><DoorOpen size={20} /></IconTile>} title="Door and evening summary" sub={sub(DOOR, gym.graceDays ? `Door stays open ${days(gym.graceDays)} after a fee is due` : "Door pauses the day after a fee is due")} />
        <Row href="/app/whatsapp?open=wording" lead={<IconTile><ReceiptText size={20} /></IconTile>} title="What messages say" sub="On the WhatsApp screen" />
      </Group>
      <Group title="Safety and data">
        {role === "owner" && <Row onClick={() => open("visits")} lead={<IconTile><ShieldCheck size={20} /></IconTile>} title="Visits by Nafaro support" sub={!visits ? "When we looked inside to help" : visits.some(visitOpen) ? <span className="font-medium text-due">Open now</span> : visits.length ? `${visits.length} so far` : "Nobody has looked inside"} />}
        <Row onClick={() => open("data")} lead={<IconTile><Database size={20} /></IconTile>} title="Your data" sub="Download it, and how it's kept" />
      </Group>

      {part === "gym" && <GymPart form={form} onClose={close} />}
      {part === "fees" && <FeesPart form={form} onClose={close} />}
      {part === "door" && <DoorPart form={form} onClose={close} />}
      {part === "plans" && <Part title="Plans and prices" onClose={close}><Plans /></Part>}
      {part === "staff" && <StaffPart onClose={close} />}
      {part === "reminders" && <SchedulePart title="Reminders and messages" onClose={close} />}
      {part === "visits" && role === "owner" && <VisitsPart visits={visits} onClose={close} />}
      {part === "data" && <DataPart onClose={close} />}
    </>
  );
}
