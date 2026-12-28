/**
 * A stand-in ZKTeco machine, written from the documents listed in docs/DOOR.md. It shows that our side keeps
 * to the protocol; it proves nothing about a real machine.
 *
 *   npx tsx scripts/fake-device.ts --url http://localhost:3000/d/1234567890 --serial CKJF200000001
 *
 * --url      what you would type on the machine: the address from the app's "Add a door machine" screen
 * --secret   sends x-gateway-secret, to talk to the app without the gateway
 * --kind     attendance (default) or access
 * --poll     seconds between polls (default: what the server asks for)
 * Then type: enrol 1001 · scan 1001 · users · offline · online · reset · quit
 */
import { createInterface } from "node:readline";

export interface FakeUser { name: string; group: number; privilege: number; fingers: number }
export interface FakeOptions {
  url: string; serial: string; secret?: string; ip?: string; kind?: "attendance" | "access"; zone?: string; now?: () => Date; aspx?: boolean;
  /** Firmware that takes a group change but never applies it. */
  ignoresGroups?: boolean;
  /** Commands answered with this code instead of being carried out. */
  refuse?: (command: string) => number | null;
  /** Never confirms commands. */
  silent?: boolean;
}

export class FakeDevice {
  users = new Map<number, FakeUser>();
  allowed = new Set<number>(); // access machines: who may use door 1
  queue: string[] = []; // scans waiting to be uploaded
  log: string[] = [];
  options: Record<string, string> = {};
  online = true;
  registered = false;
  stamp = 0;
  received: string[] = []; // every command, as the server wrote it
  constructor(public o: FakeOptions) {}

  private time() {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: this.o.zone ?? "Asia/Karachi", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(this.o.now?.() ?? new Date()).map((x) => [x.type, x.value]));
    return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
  }
  async call(method: "GET" | "POST", path: string, query: Record<string, string> = {}, body?: string) {
    if (!this.online) throw new Error("offline");
    const [name, ...rest] = path.split("?");
    const u = `${this.o.url}/iclock/${name}${this.o.aspx ? ".aspx" : ""}?${new URLSearchParams({ SN: this.o.serial, ...query })}${rest.length ? `&${rest.join("?")}` : ""}`;
    const r = await fetch(u, { method, body, redirect: "manual", headers: { "user-agent": "iClock Proxy/1.09", ...(this.o.secret ? { "x-gateway-secret": this.o.secret } : {}), ...(this.o.ip ? { "x-device-ip": this.o.ip } : {}), ...(body !== undefined ? { "content-type": "text/plain" } : {}) } });
    return { status: r.status, text: await r.text() };
  }

  /** What a machine does when it starts: ask for its settings, and register first if it is an access machine. */
  async start() {
    const access = this.o.kind === "access";
    const hello = { options: "all", pushver: access ? "3.1.2" : "2.4.1", language: "69", ...(access ? { DeviceType: "acc" } : {}) };
    let r = await this.call("GET", "cdata", hello);
    if (r.status !== 200) return r;
    if (access && !/RegistryCode=/.test(r.text)) {
      const reg = await this.call("POST", "registry", {}, `DeviceType=acc,~DeviceName=Stand-in access,FirmVer=Fake 2.0,PushVersion=3.1.2,LockCount=1`);
      if (!/^RegistryCode=\w+/.test(reg.text)) return reg;
      const push = await this.call("GET", "push");
      if (push.status !== 200) return push;
      r = await this.call("GET", "cdata", hello);
    }
    for (const l of r.text.split("\n")) { const i = l.indexOf("="); if (i > 0) this.options[l.slice(0, i)] = l.slice(i + 1); }
    this.registered = access ? r.text.startsWith("registry=ok") : r.text.startsWith("GET OPTION FROM");
    if (this.registered && !access) await this.call("POST", "cdata", { table: "options" }, "~DeviceName=Stand-in F18,FWVersion=Fake 1.0,~OEMVendor=ZKTeco");
    return r;
  }
  info() {
    const fingers = [...this.users.values()].reduce((n, u) => n + u.fingers, 0);
    return `Fake 1.0,${this.users.size},${fingers},${this.queue.length},192.168.1.201,10,7,15,0,111`;
  }
  /** One round: upload what is waiting, then ask for changes, carry them out and report. Returns how many commands came. */
  async poll(): Promise<number> {
    await this.upload();
    const r = await this.call("GET", "getrequest", { INFO: this.info() });
    if (r.status !== 200) throw new Error(`getrequest: ${r.status} ${r.text.slice(0, 80)}`);
    const commands = r.text.split(/\r?\n/).filter((l) => l.startsWith("C:"));
    const done = commands.map((l) => {
      const [, id, cmd] = /^C:(\d+):(.*)$/.exec(l) ?? [];
      this.received.push(cmd);
      return `ID=${id}&Return=${this.o.refuse?.(cmd) ?? this.run(cmd)}&CMD=DATA`;
    });
    if (done.length && !this.o.silent) await this.call("POST", "devicecmd", {}, done.join("\n") + "\n");
    return commands.length;
  }
  /** Polls until the server has nothing more to change. */
  async settle(max = 60) { for (let i = 0; i < max; i++) if (!(await this.poll())) return; throw new Error("still sending"); }

  private run(cmd: string): number {
    const m = /^DATA (UPDATE|DELETE) (\w+) (.*)$/.exec(cmd);
    if (!m) return ["INFO", "CHECK"].includes(cmd) ? 0 : -1002;
    const f = Object.fromEntries(m[3].split("\t").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).toLowerCase(), p.slice(i + 1)]; }));
    const pin = Number(f.pin), table = m[2].toLowerCase();
    if (!pin) return -1002;
    if (table === "userauthorize") {
      if (this.o.kind !== "access") return -1004;
      if (m[1] === "UPDATE") { this.allowed.add(pin); return 0; }
      return this.allowed.delete(pin) ? 0 : -1;
    }
    if (table !== (this.o.kind === "access" ? "user" : "userinfo")) return -1004;
    if (m[1] === "DELETE") return this.users.delete(pin) ? 0 : -1;
    const old = this.users.get(pin);
    this.users.set(pin, { name: f.name ?? old?.name ?? "", group: this.o.ignoresGroups ? (old?.group ?? 1) : Number(f.grp ?? old?.group ?? 1), privilege: Number(f.pri ?? f.privilege ?? 0), fingers: old?.fingers ?? 0 });
    return 0;
  }

  /** Somebody at the machine's menu enrols a fingerprint. */
  enrol(pin: number, name = "") {
    const u = this.users.get(pin) ?? { name, group: 1, privilege: 0, fingers: 0 };
    u.fingers++;
    this.users.set(pin, u);
  }
  /** A finger on the reader. Returns whether this machine would open the door, and keeps the record for the next upload. */
  scan(pin: number, opts: { at?: string; verify?: number } = {}): boolean {
    const u = this.users.get(pin);
    const known = !!u && u.fingers > 0;
    const open = known && (this.o.kind === "access" ? this.allowed.has(pin) : u!.group === 1);
    const at = opts.at ?? this.time();
    if (this.o.kind === "access") this.queue.push(`time=${at}\tpin=${known ? pin : 0}\tcardno=0\teventaddr=1\tevent=${known ? (open ? 0 : 23) : 34}\tinoutstatus=0\tverifytype=${opts.verify ?? 1}\tindex=${++this.stamp}`);
    else if (known) this.queue.push(`${pin}\t${at}\t0\t${opts.verify ?? 1}\t0\t0\t0`);
    return open;
  }
  /** Sends waiting scans. They are kept until the server says OK, like the real thing. */
  async upload() {
    if (!this.queue.length) return;
    const batch = [...this.queue];
    const access = this.o.kind === "access";
    const r = await this.call("POST", "cdata", { table: access ? "rtlog" : "ATTLOG", Stamp: String((this.stamp += access ? 0 : batch.length)) }, batch.join("\n") + "\n");
    if (r.status === 200 && r.text.startsWith("OK")) this.queue.splice(0, batch.length);
    return r;
  }
  reset() { this.users.clear(); this.allowed.clear(); }
}

async function main() {
  const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const url = arg("url"), serial = arg("serial");
  if (!url || !serial) { console.log("Usage: npx tsx scripts/fake-device.ts --url http://localhost:3000/d/KEY --serial SERIAL [--secret …] [--kind access] [--poll 5]"); process.exit(1); }
  const d = new FakeDevice({ url: url.replace(/\/$/, ""), serial, secret: arg("secret"), kind: arg("kind") === "access" ? "access" : "attendance" });
  const hello = await d.start();
  console.log(`${hello.status}\n${hello.text.slice(0, 800)}`);
  const every = Number(arg("poll") ?? d.options.Delay ?? d.options.RequestDelay ?? 30) * 1000;
  const round = async () => {
    try {
      if (d.online && !d.registered) await d.start();
      const before = d.received.length;
      await d.poll();
      for (const c of d.received.slice(before)) console.log("  ← " + c.replace(/\t/g, "  "));
    } catch (e) { console.log(`  (${(e as Error).message})`); }
  };
  setInterval(round, every);
  await round();
  createInterface({ input: process.stdin }).on("line", async (line) => {
    const [cmd, n] = line.trim().split(/\s+/);
    if (cmd === "enrol") { d.enrol(Number(n)); console.log(`finger enrolled for ${n}`); }
    else if (cmd === "scan") { console.log(d.scan(Number(n)) ? "DOOR OPENS" : "door stays shut"); if (d.online) await d.upload(); }
    else if (cmd === "users") for (const [p, u] of d.users) console.log(`${p}  ${u.name}  group ${u.group}  ${u.fingers} fingers${d.o.kind === "access" ? (d.allowed.has(p) ? "  allowed" : "  not allowed") : ""}`);
    else if (cmd === "offline" || cmd === "online") { d.online = cmd === "online"; console.log(cmd); }
    else if (cmd === "reset") { d.reset(); console.log("memory cleared"); }
    else if (cmd === "quit") process.exit(0);
  });
}
if (process.argv[1]?.endsWith("fake-device.ts")) void main();
