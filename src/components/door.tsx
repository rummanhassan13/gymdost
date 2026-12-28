"use client";
import { AlertTriangle, Copy, KeyRound, Plus, Printer, RefreshCw, Settings2, Share, Wifi, WifiOff } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useId, useRef, useState } from "react";
import { act, api, useApi } from "@/lib/api";
import { codeMeaning, PAUSE_NAME, type DoorDevice, type PauseMethod } from "@/lib/door";
import { fmtDateTime, timeAgo } from "@/lib/format";
import { nDays } from "@/lib/members";
import { toast } from "@/lib/toast";
import { SheetFoot } from "./phone/sheet";
import { usePhone } from "./phone/use-phone";
import { useCanDo, useCanWrite, useGym, useMe } from "./session";
import { Button, cx, Empty, Field, inputCls, Modal, Panel, PanelHead, Pill } from "./ui";

const doDevice = (id: string, action: string, title: string, body?: string) => act(() => api.post(`/api/devices/${id}/action`, { action }), { title, body });

function Address({ d }: { d: DoorDevice }) {
  if (!d.address) return <p className="text-sm text-overdue">The door address isn&apos;t set up on this server yet (DOOR_URL). Ask Nafaro support.</p>;
  const u = new URL(d.address);
  return (
    <div className="space-y-3 text-sm app:text-[15px] app:leading-snug">
      <p>On the machine: <span className="font-medium">Menu → COMM. → Cloud Server Setting</span> (also called ADMS). Turn on <span className="font-medium">Enable Domain Name</span> and type this as the server address:</p>
      <div className="flex items-center gap-2 rounded-[10px] bg-chalk px-3 py-2.5 app:rounded-[14px] app:py-2 app:pl-4 app:pr-1.5">
        <code className="min-w-0 flex-1 break-all text-[15px]">{d.address}</code>
        <Button size="sm" variant="ghost" className="app:size-11 app:shrink-0 app:px-0!" aria-label="Copy the address" onClick={() => navigator.clipboard?.writeText(d.address!).then(() => toast({ tone: "ok", title: "Address copied" }), () => {})}><Copy size={14} /></Button>
      </div>
      <p className="text-ink-2">Port {u.port || "80"}. HTTPS and proxy off. If the machine won&apos;t take <code>http://</code>, leave that part out. Then restart the machine.</p>
      {d.keyRequired && <p className="flex gap-2 text-ink-2"><KeyRound size={15} className="mt-0.5 shrink-0" /> The number at the end is this machine&apos;s key. Don&apos;t share it: it&apos;s what stops somebody else pretending to be your door.</p>}
    </div>
  );
}

export function AddDevice({ open, onClose }: { open: boolean; onClose: (id?: string) => void }) {
  const [serial, setSerial] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <Modal open={open} onClose={() => onClose()} title="Add a door machine">
      <form id={id} className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const r = await act(() => api.post<{ id: string }>("/api/devices", { serial, name: name || "Door" }), { title: "Machine added", body: "Now type its address on the machine." });
        setBusy(false);
        if (r) { setSerial(""); setName(""); onClose(r.id); }
      }}>
        <Field label="Serial number" hint="On the sticker, or on the machine under Menu → System info → Device info.">
          <input className={inputCls} value={serial} onChange={(e) => setSerial(e.target.value)} autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="done" />
        </Field>
        <Field label="Name" hint="For example: Main door, or Ladies' entrance."><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Door" maxLength={40} /></Field>
        <p className="text-sm text-ink-2 app:text-[15px] app:leading-snug">Works with ZKTeco machines that have a Cloud Server (ADMS) setting. A member&apos;s number in Nafaro must be the same as their user ID on the machine.</p>
        <SheetFoot className="flex justify-end gap-2"><Button type="button" className="app:hidden" onClick={() => onClose()}>Cancel</Button><Button variant="dark" type="submit" form={id} className="app:flex-1" disabled={busy || serial.trim().length < 4}>Add machine</Button></SheetFoot>
      </form>
    </Modal>
  );
}

const PAUSE_HELP: Record<PauseMethod, string> = {
  group: "Best for most fingerprint and face machines. The fingerprint stays on the machine; the member moves to an access group that opens no door. Check this once on your machine.",
  authorize: "For access-control machines. The fingerprint stays; the permission for the door is taken away.",
  delete: "Last choice. The member is deleted from the machine, so they must enrol their fingerprint again after they pay.",
};

export function DeviceSettings({ d, onClose }: { d: DoorDevice; onClose: () => void }) {
  const [name, setName] = useState(d.name);
  const [method, setMethod] = useState(d.pauseMethod);
  const [group, setGroup] = useState(String(d.pauseGroup));
  const [sure, setSure] = useState<"remove" | "newKey" | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async (b: object, title: string) => { setBusy(true); const r = await act(() => api.patch(`/api/devices/${d.id}`, b), { title }); setBusy(false); return r; };
  const methods = (d.kind === "access" ? ["authorize", "delete"] : ["group", "delete"]) as PauseMethod[];
  const question = useRef<HTMLDivElement>(null);
  useEffect(() => { if (sure) question.current?.scrollIntoView?.({ block: "nearest" }); }, [sure]);
  const changed = name.trim() !== d.name || method !== d.pauseMethod || Number(group) !== d.pauseGroup;
  return (
    <Modal open onClose={onClose} title={d.name} width={600}>
      <div className="space-y-6 app:[&_label.flex]:text-[15px] app:[&_label.flex]:leading-snug">
        <section className="space-y-2"><h3 className="font-semibold">Connect it</h3><Address d={d} /></section>

        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); await change({ name: name.trim(), pauseMethod: method, ...(method === "group" ? { pauseGroup: Number(group) } : {}) }, "Machine settings saved"); }}>
          <Field label="Name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">How to stop a member whose fee is late</legend>
            <div className="space-y-2">
              {methods.map((m) => (
                <label key={m} className={cx("flex cursor-pointer gap-3 rounded-[12px] border p-3 text-sm app:p-4", method === m ? "border-iron" : "border-line")}>
                  <input type="radio" name="method" className="mt-1 app:mt-0.5 app:size-5 app:shrink-0 app:accent-[#18252b]" checked={method === m} onChange={() => setMethod(m)} />
                  <span><span className="font-medium">{PAUSE_NAME[m]}</span><span className="mt-0.5 block text-ink-2">{PAUSE_HELP[m]}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
          {method === "group" && <Field label="Access group for paused members" hint="2 to 99. It must be a group nobody else uses and that isn't in the machine's unlock combinations."><input className={cx(inputCls, "max-w-[120px]")} inputMode="numeric" value={group} onChange={(e) => setGroup(e.target.value.replace(/\D/g, "").slice(0, 2))} /></Field>}
          {method === "delete" && d.pauseMethod !== "delete" && <p className="rounded-[10px] bg-overdue-soft px-3 py-2.5 text-sm text-overdue">Everyone who is late now will be deleted from this machine, fingerprint included. They have to enrol again after they pay.</p>}
          <Button variant="dark" type="submit" className="app:w-full" disabled={busy || !changed || !name.trim() || (method === "group" && Number(group) < 2)}>Save</Button>
        </form>

        <section className="space-y-3 border-t border-line pt-4">
          <h3 className="font-semibold">Safety</h3>
          <label className="flex gap-3 text-sm app:py-1"><input type="checkbox" className="mt-1 app:mt-0 app:size-6 app:shrink-0 app:accent-[#18252b]" checked={d.keyRequired} disabled={busy} onChange={(e) => change({ keyRequired: e.target.checked }, e.target.checked ? "Key turned on" : "Key turned off")} />
            <span><span className="font-medium">Ask for the key in the address</span><span className="mt-0.5 block text-ink-2">Turn off only if your machine can&apos;t take an address with something after the name. Without it, anyone who knows the serial number can read members&apos; names and numbers and send false scans.</span></span></label>
          <label className="flex gap-3 text-sm app:py-1"><input type="checkbox" className="mt-1 app:mt-0 app:size-6 app:shrink-0 app:accent-[#18252b]" checked={!!d.lockedIp} disabled={busy} onChange={(e) => change({ lockIp: e.target.checked }, e.target.checked ? "Locked to this internet address" : "Any internet address works again")} />
            <span><span className="font-medium">Only from the gym&apos;s current internet address{d.lastIp ? ` (${d.lastIp})` : ""}</span><span className="mt-0.5 block text-ink-2">Only if your internet has a fixed address. Otherwise the machine is cut off when the address changes.</span></span></label>
        </section>

        <section className="flex flex-wrap gap-2 border-t border-line pt-4 app:grid app:grid-cols-2 app:[&>*]:h-12 app:[&>*]:text-[15px] app:[&>:first-child]:col-span-2 app:[&>:last-child]:col-span-2 app:[&>:last-child]:mt-3">
          <Button size="sm" onClick={() => doDevice(d.id, "sync", "Sending everyone again", "It takes a few minutes. The door keeps working.")}><RefreshCw size={14} /> Sync everything again</Button>
          <Button size="sm" onClick={() => setSure("newKey")}><KeyRound size={14} /> New key</Button>
          <Button size="sm" onClick={() => change({ active: !d.active }, d.active ? "Machine turned off" : "Machine turned on")}>{d.active ? "Turn off" : "Turn on"}</Button>
          <Button size="sm" variant="danger" onClick={() => setSure("remove")}>Remove</Button>
        </section>
        {sure && (
          <div ref={question} role="alertdialog" aria-label={sure === "remove" ? "Remove this machine?" : "Make a new key?"} className="rounded-[12px] bg-overdue-soft p-4 text-sm app:rounded-[14px] app:text-[15px] app:leading-snug app:[&_button]:h-12 app:[&_button]:flex-1 app:[&_button]:px-2 app:[&_button]:text-[15px]">
            <p>{sure === "remove" ? "Nafaro stops talking to this machine. Members stay on it as they are now, so clear the machine itself if you sell it. Past check-ins are kept." : "The old address stops working at once. You have to type the new one on the machine."}</p>
            <div className="mt-3 flex gap-2"><Button size="sm" onClick={() => setSure(null)}>Cancel</Button>
              <Button size="sm" variant="danger" onClick={async () => { await doDevice(d.id, sure, sure === "remove" ? "Machine removed" : "New key made"); if (sure === "remove") onClose(); setSure(null); }}>{sure === "remove" ? "Yes, remove it" : "Yes, make a new key"}</Button></div>
          </div>
        )}
        <p className="text-xs text-ink-3">{[d.model, d.firmware, `serial ${d.serial}`, d.userCount !== null && `${d.userCount} people, ${d.fingerCount ?? 0} fingerprints, ${d.faceCount ?? 0} faces on it`].filter(Boolean).join(" · ")}</p>
      </div>
    </Modal>
  );
}

function DeviceRow({ d, onSettings }: { d: DoorDevice; onSettings: () => void }) {
  const boss = useCanDo("devices");
  const gym = useGym();
  const state = !d.active ? "off" : !d.pairedAt ? "new" : d.online ? "online" : "offline";
  return (
    <div className="px-5 py-4 app:px-4 app:[&_p.text-sm]:text-[15px]">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 break-words font-medium">{d.name}{d.model && <span className="font-normal text-ink-3"> · {d.model}</span>}</p>
        {state === "online" ? <Pill tone="ok"><Wifi size={12} /> Online</Pill> : state === "offline" ? <Pill tone="bad"><WifiOff size={12} /> Offline</Pill> : <Pill tone={state === "new" ? "warn" : "neutral"}>{state === "new" ? "Not connected yet" : "Turned off"}</Pill>}
        {boss && <Button size="sm" variant="ghost" className="app:-mr-2 app:size-11 app:px-0!" onClick={onSettings} aria-label={`Settings for ${d.name}`}><Settings2 size={15} /></Button>}
      </div>
      {state === "new" ? (
        <div className="mt-3">
          {d.keyRequired ? (boss ? <Address d={d} /> : <p className="text-sm text-ink-2">The owner or manager still has to connect it.</p>) : d.lastSeenAt ? (
            <div className="space-y-2 text-sm"><p>A machine with serial number {d.serial} is calling{d.lastIp ? ` from ${d.lastIp}` : ""}. Is it yours? Press this on the same internet connection as the machine.</p>
              {boss && <Button size="sm" variant="dark" className="app:h-12 app:w-full app:text-[16px]" onClick={() => doDevice(d.id, "confirm", "Machine connected", "Members are being sent to it now.")}>Yes, that&apos;s our machine</Button>}</div>
          ) : boss && <Address d={d} />}
        </div>
      ) : (
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 app:text-[16px] app:[&_dt]:text-[14px]">
          <div><dt className="text-xs text-ink-3">Last heard from</dt><dd>{d.lastSeenAt ? timeAgo(d.lastSeenAt) : "never"}</dd></div>
          <div><dt className="text-xs text-ink-3">Members on it</dt><dd>{d.members}</dd></div>
          <div><dt className="text-xs text-ink-3">Access paused</dt><dd className={cx(d.paused > 0 && "text-overdue")}>{d.paused}</dd></div>
          <div><dt className="text-xs text-ink-3">Waiting to be sent</dt><dd>{d.waiting}</dd></div>
        </dl>
      )}
      {d.alert && d.active && (
        <div className="mt-3 flex gap-2 rounded-[10px] bg-due-soft px-3 py-2.5 text-sm text-due" role="alert">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" /><span className="flex-1">{d.alert}{d.alertAt && <span className="block text-xs">{fmtDateTime(d.alertAt)}</span>}</span>
          {boss && <button className="self-start text-xs underline app:-my-2.5 app:-mr-2 app:flex app:size-11 app:items-center app:justify-center app:text-[15px] app:font-medium" onClick={() => doDevice(d.id, "dismiss", "Noted")}>OK</button>}
        </div>
      )}
      {d.failing > 0 && <p className="mt-3 text-sm text-overdue">{d.failing} {d.failing === 1 ? "member" : "members"} couldn&apos;t be changed on the machine: {codeMeaning(d.failCode)}. It keeps trying. Members who should be stopped may still get in.</p>}
      {state === "offline" && <p className="mt-3 text-sm text-ink-2">The door keeps working with the list it has. Payments and pauses reach it, and scans reach you, when it&apos;s back online.</p>}
      {d.pauseMethod === "delete" && d.pairedAt && <p className="mt-3 text-xs text-ink-3">Late members are deleted from this machine and must enrol again after they pay.</p>}
      {state === "online" && <p className="mt-3 text-xs text-ink-3">Members are stopped {gym.graceDays ? `when a fee is more than ${nDays(gym.graceDays)} late` : "the day after the due date"}.</p>}
    </div>
  );
}

export function DevicesPanel() {
  const { data, error, loading } = useApi<DoorDevice[]>("/api/devices", { refreshInterval: 30_000 });
  const boss = useCanDo("devices");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const picked = data?.find((d) => d.id === open);
  return (
    <Panel>
      <PanelHead title="Door machines" sub="They report every scan and follow the fee dates by themselves." action={boss && <Button size="sm" className="app:h-11" onClick={() => setAdding(true)}><Plus size={14} /> Add</Button>} />
      {error && !data ? <p className="px-5 py-6 text-sm text-overdue">{error.message}</p> : loading && !data ? <p className="px-5 py-8 text-sm text-ink-3">Loading…</p>
        : !data?.length ? <Empty title="No door machine yet" body="Connect a ZKTeco fingerprint or face machine, or use the QR code. Members can also be checked in at the desk." action={boss && <Button size="sm" variant="dark" className="app:h-12 app:px-5 app:text-[16px]" onClick={() => setAdding(true)}>Add a door machine</Button>} />
        : <div className="divide-y divide-line">{data.map((d) => <DeviceRow key={d.id} d={d} onSettings={() => setOpen(d.id)} />)}</div>}
      <AddDevice open={adding} onClose={() => setAdding(false)} />
      {picked && <DeviceSettings key={`${picked.id}${picked.pauseMethod}${picked.kind}`} d={picked} onClose={() => setOpen(null)} />}
    </Panel>
  );
}

/** The code as a picture with the gym's name on it, to send to a computer or a print shop: phones print badly. */
async function sendCode({ url, gym }: { url: string; gym: string }) {
  const code = document.createElement("canvas"), page = document.createElement("canvas");
  await QRCode.toCanvas(code, url, { width: 960, margin: 2, errorCorrectionLevel: "M", color: { dark: "#18252b", light: "#ffffff" } });
  page.width = 1200; page.height = 1560;
  const p = page.getContext("2d")!;
  p.fillStyle = "#ffffff"; p.fillRect(0, 0, page.width, page.height);
  p.fillStyle = "#18252b"; p.textAlign = "center";
  p.font = "700 76px sans-serif"; p.fillText(gym, 600, 150, 1080);
  p.font = "400 48px sans-serif"; p.fillText("Scan to check in", 600, 230, 1080);
  p.drawImage(code, 120, 290, 960, 960);
  p.font = "400 38px sans-serif"; p.fillText("Open your phone's camera and point it here.", 600, 1350, 1080); p.fillText("First time: enter your phone and member number.", 600, 1410, 1080);
  const blob = await new Promise<Blob | null>((ok) => page.toBlob(ok, "image/png"));
  if (!blob) throw new Error("no picture");
  const file = new File([blob], "check-in-code.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] });
  const a = document.createElement("a"), at = URL.createObjectURL(blob);
  a.href = at; a.download = file.name; a.click();
  setTimeout(() => URL.revokeObjectURL(at), 10_000);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export function QrPanel() {
  const { data, error } = useApi<{ url: string; gym: string }>("/api/checkins/qr");
  const { role } = useMe();
  const canWrite = useCanWrite();
  const [svg, setSvg] = useState("");
  const [sure, setSure] = useState(false);
  const phone = usePhone();
  const send = () => sendCode(data!).catch((e: Error) => { if (e.name !== "AbortError") toast({ tone: "warn", title: "The picture couldn't be made. Try Print instead." }); }); // AbortError: they closed the share window
  useEffect(() => { if (data) void QRCode.toString(data.url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#18252b", light: "#ffffff" } }).then(setSvg); }, [data]);
  const print = () => {
    const w = window.open("", "_blank", "width=700,height=900");
    if (!w) return toast({ tone: "warn", title: "Allow pop-ups to print the code." });
    w.document.write(`<!doctype html><title>Check-in code</title><style>body{font-family:sans-serif;text-align:center;padding:8vh 6vw;color:#18252b}h1{font-size:40px;margin:0}p{font-size:22px}svg{width:min(70vw,460px)}</style><h1>${esc(data!.gym)}</h1><p>Scan to check in</p>${svg}<p>Open your phone's camera and point it here.<br>First time: enter your phone and member number.</p>`);
    w.document.close(); w.focus(); w.print();
  };
  return (
    <Panel>
      <PanelHead title="QR check-in" sub="For gyms without a door machine, or as a backup" />
      <div className="p-5 text-center app:[&>p]:text-[15px] app:[&>p]:leading-snug">
        {svg ? <div className="mx-auto w-[180px]" dangerouslySetInnerHTML={{ __html: svg }} aria-label="Check-in QR code" role="img" /> : <div className="mx-auto size-[180px] rounded bg-chalk" />}
        {error && !data && <p className="mt-2 text-sm text-overdue">{error.message}</p>}
        <p className="mt-3 text-sm text-ink-2">Print it for the entrance. Members scan it with their phone and get a green or red screen to show at the desk. It doesn&apos;t open a door.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2 app:[&>*]:h-12 app:[&>*]:flex-1 app:[&>*]:px-3 app:[&>*]:text-[15px]">
          {phone && <Button size="sm" variant="dark" disabled={!svg} onClick={send}><Share size={17} aria-hidden /> Send or save</Button>}
          <Button size="sm" variant={phone ? "outline" : "dark"} disabled={!svg} onClick={print}><Printer size={14} /> Print</Button>
          {role === "owner" && canWrite && <Button size="sm" className="app:basis-full!" onClick={() => setSure(true)}>Make a new code</Button>}
        </div>
        {sure && (
          <div className="mt-4 rounded-[12px] bg-due-soft p-3 text-left text-sm text-due app:rounded-[14px] app:p-4 app:text-[15px] app:[&_button]:h-12 app:[&_button]:flex-1 app:[&_button]:px-2 app:[&_button]:text-[15px]">
            <p>The printed code stops working at once. You have to print the new one.</p>
            <div className="mt-2 flex gap-2"><Button size="sm" onClick={() => setSure(false)}>Cancel</Button><Button size="sm" variant="dark" onClick={async () => { await act(() => api.post("/api/checkins/qr"), { title: "New code made", body: "Print it and replace the old one." }); setSure(false); }}>Yes, make a new one</Button></div>
          </div>
        )}
      </div>
    </Panel>
  );
}
