import { isIsoDate, zonedInstant } from "@/lib/dates";

/**
 * The text formats ZKTeco machines speak ("push protocol", "ADMS"). Pure functions, no database.
 * Which parts are documented, which are inferred and which nobody has proven is in docs/DOOR.md.
 */
export type PauseMethod = "group" | "authorize" | "delete";
export type Want = "enabled" | "paused" | "removed";
export type ScanMethod = "fingerprint" | "face" | "card" | "pin";

/* ---------- commands to the machine ---------- */
/** Names reach the machine inside tab- and line-separated text, so nothing in a name may act as a separator. */
export function deviceName(name: string, code: number) {
  const clean = name.normalize("NFC").replace(/[\p{C}\p{Z}=&]+/gu, " ").trim();
  let out = "", bytes = 0;
  for (const ch of clean) { // machines keep about 24 bytes; never cut a letter in half
    bytes += Buffer.byteLength(ch);
    if (bytes > 24) break;
    out += ch;
  }
  return out.trim() || `Member ${code}`;
}

/** Commands that bring one member to the wanted state. They count as done only when all of them succeed. */
export function memberCommands(d: { kind: "attendance" | "access"; pauseMethod: PauseMethod; pauseGroup: number }, m: { code: number; name: string }, want: Want): string[] {
  if (!Number.isInteger(m.code) || m.code < 1) throw new Error("bad member number");
  const name = deviceName(m.name, m.code);
  if (d.kind === "access" || d.pauseMethod === "authorize") {
    const forget = `DATA DELETE userauthorize Pin=${m.code}`;
    if (want === "removed" || (want === "paused" && d.pauseMethod === "delete")) return [forget, `DATA DELETE user Pin=${m.code}`];
    const user = `DATA UPDATE user Pin=${m.code}\tName=${name}\tPrivilege=0`;
    // Old permissions are removed first: some firmware adds new ones on top instead of replacing them.
    return want === "paused" ? [forget, user] : [user, forget, `DATA UPDATE userauthorize Pin=${m.code}\tAuthorizeTimezoneId=1\tAuthorizeDoorId=1`];
  }
  if (want === "removed" || (want === "paused" && d.pauseMethod === "delete")) return [`DATA DELETE USERINFO PIN=${m.code}`];
  return [`DATA UPDATE USERINFO PIN=${m.code}\tName=${name}\tPri=0\tGrp=${want === "paused" ? d.pauseGroup : 1}`];
}

/** Return codes: 0 is success. -1 on a delete means the machine had nothing to delete, which is just as good. */
export const commandWorked = (command: string, code: number) => code >= 0 || (code === -1 && command.startsWith("DATA DELETE "));

/** Results come as "ID=1&Return=0&CMD=DATA", several per body, or with one field per line. */
export function parseResults(body: string): { id: number; code: number }[] {
  const out: { id: number; code: number }[] = [];
  let id: number | null = null;
  for (const part of body.split(/[&\r\n]+/).slice(0, 2000)) {
    const [, k, v] = /^\s*(ID|Return)\s*=\s*(-?\d{1,15})\s*$/i.exec(part) ?? [];
    if (!k) continue;
    if (k.toUpperCase() === "ID") id = Number(v);
    else if (id !== null) { out.push({ id, code: Math.max(-2_000_000_000, Math.min(2_000_000_000, Number(v))) }); id = null; }
  }
  return out;
}

/* ---------- settings we answer with ---------- */
/** Whole hours, or minutes for zones like +5:30. */
export function timeZoneValue(zone: string, at: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  const min = Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(at.getTime() / 60_000) * 60_000) / 60_000);
  return min % 60 === 0 ? min / 60 : min;
}
/**
 * TransFlag, by position: scans, operations, scan photos, new fingerprints, new users, fingerprint pictures,
 * changed users, changed fingerprints, new faces, user photos, work codes, face photos.
 * We ask only for scans, operations and user records: fingerprints and faces stay on the machine.
 */
const TRANS_FLAG = "110010100000";
export const attendanceOptions = (o: { serial: string; attlogStamp: string; operlogStamp: string; poll: number; zone: number }) => [
  `GET OPTION FROM: ${o.serial}`,
  `Stamp=${o.attlogStamp}`, `OpStamp=${o.operlogStamp}`, // older firmware reads these names
  `ATTLOGStamp=${o.attlogStamp}`, `OPERLOGStamp=${o.operlogStamp}`, "ATTPHOTOStamp=9999",
  `ErrorDelay=${o.poll}`, `Delay=${o.poll}`, "TransTimes=00:00;14:05", "TransInterval=1", `TransFlag=${TRANS_FLAG}`,
  `TimeZone=${o.zone}`, "Realtime=1", "Encrypt=0", "ServerVer=2.4.1", "PushProtVer=2.4.1", "SupportPing=1",
].join("\n") + "\n";
export const accessOptions = (o: { registryCode: string; poll: number; sessionId: string }, registered: boolean) => [
  ...(registered ? ["registry=ok", `RegistryCode=${o.registryCode}`] : []),
  "ServerVersion=3.1.2", "ServerName=GymDost", registered ? "PushProtVer=3.1.2" : "PushVersion=3.1.2",
  `ErrorDelay=${o.poll}`, `RequestDelay=${o.poll}`, "TransTimes=00:00;14:05", "TransInterval=1", "TransTables=User Transaction",
  "Realtime=1", `SessionID=${o.sessionId}`, "TimeoutSec=20",
].join("\n") + "\n";

/* ---------- what the machine tells us ---------- */
export interface Scan { code: string; time: string; at: string; method: ScanMethod; refused: boolean; opened: boolean | null; clockWrong: boolean }

const METHOD: Record<string, ScanMethod> = { "0": "pin", "2": "pin", "3": "pin", "4": "card", "15": "face" };
const scanMethod = (v: string | undefined): ScanMethod => METHOD[v ?? ""] ?? "fingerprint";
/** Numbers only, without leading zeros. Anything else is kept (cleaned) so it shows up as unknown. */
function pin(raw: string) {
  const v = raw.trim();
  if (/^\d{1,14}$/.test(v)) return v.replace(/^0+(?=\d)/, "");
  const c = v.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 24);
  return c ? `?${c}` : null;
}
/**
 * The machine writes its own wall clock, which is set to the gym's time zone.
 * A clock that is ahead, or lost its battery and restarted in 2000, can't be right: those scans get the time they arrived.
 */
function when(time: string, zone: string, now: Date): { at: string; clockWrong: boolean } | null {
  const [, d, t] = /^(\d{4}-\d{2}-\d{2})[ T]((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d)$/.exec(time) ?? [];
  if (!d || !isIsoDate(d)) return null;
  const at = zonedInstant(d, t, zone);
  const wrong = at.getTime() > now.getTime() + 5 * 60_000 || d < "2015-01-01";
  return { at: (wrong ? now : at).toISOString(), clockWrong: wrong };
}

/** table=ATTLOG: number, time, status, way of checking, … separated by tabs. */
export function parseAttlog(body: string, zone: string, now: Date): { scans: Scan[]; bad: number } {
  const scans: Scan[] = [];
  let bad = 0;
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = line.split("\t");
    const time = (f[1] ?? "").trim();
    const code = pin(f[0]), w = when(time, zone, now);
    if (!code || code === "0" || !w) { bad++; continue; }
    scans.push({ code, time, ...w, method: scanMethod(f[3]?.trim()), refused: false, opened: null });
  }
  return { scans, bad };
}

const pairs = (line: string) => Object.fromEntries(line.split("\t").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1).trim()]; }).filter(([k]) => k));
/** Access machines pack a date into one number: months of 31 days since 2000, then seconds. */
export function unpackTime(v: number) {
  const p = (n: number) => String(n).padStart(2, "0");
  const day = Math.floor(v / 86400), s = v % 86400;
  return `${2000 + Math.floor(day / 372)}-${p((Math.floor(day / 31) % 12) + 1)}-${p((day % 31) + 1)} ${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}
/** table=rtlog and stored "transaction" records of access-control machines. Door sensors, buttons and alarms are left out. */
export function parseAccessLog(body: string, zone: string, now: Date): { scans: Scan[]; bad: number } {
  const scans: Scan[] = [];
  let bad = 0;
  for (const line of body.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const f = pairs(line.replace(/^transaction\s+/i, ""));
    const event = Number(f.event ?? f.eventtype ?? "NaN");
    const time = f.time ?? (/^\d{1,12}$/.test(f.time_second ?? "") ? unpackTime(Number(f.time_second)) : "");
    if (!Number.isInteger(event) || !time) { bad++; continue; }
    if (event >= 100) continue; // not a person at the reader
    const card = (f.cardno ?? "").replace(/[^A-Za-z0-9]/g, "");
    let code = pin(f.pin ?? "");
    if (!code || code === "0") {
      if (![27, 34].includes(event) && !/[1-9a-f]/i.test(card)) continue; // status line, nobody scanned
      code = card && /[1-9a-f]/i.test(card) ? `?card-${card.slice(-4)}` : "?"; // never the whole card number: it opens doors
    }
    const w = when(time, zone, now);
    if (!w) { bad++; continue; }
    scans.push({ code, time, ...w, method: scanMethod(f.verifytype ?? f.verified), refused: event >= 20, opened: event < 20 });
  }
  return { scans, bad };
}

/**
 * table=OPERLOG: "OPLOG 6 0 2026-12-22 10:00:00 1001 0 0 0" and "USER PIN=1\tName=…\tGrp=1".
 * Fingerprint, face and photo lines are ignored and never stored. Operations from before `since` are history.
 */
export function parseOperlog(body: string, zone: string, since: string) {
  const out = { wiped: false, changed: [] as number[], users: [] as { code: number; group: number }[] };
  for (const line of body.split(/\r?\n/)) {
    const op = /^OPLOG\s+(\d{1,3})\s+\S+\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2}:\d{2})(?:\s+(\d{1,9})\b)?/i.exec(line);
    if (op && isIsoDate(op[2]) && zonedInstant(op[2], op[3], zone).toISOString() >= since) {
      if (["13", "22"].includes(op[1])) out.wiped = true; // data cleared, factory settings
      if (op[1] === "9" && Number(op[4])) out.changed.push(Number(op[4])); // a user deleted on the machine
    }
    const user = /^USER\s+(.*)$/i.exec(line);
    if (user) {
      const f = pairs(user[1]);
      if (/^\d{1,9}$/.test(f.pin ?? "") && /^\d{1,3}$/.test(f.grp ?? "")) out.users.push({ code: Number(f.pin), group: Number(f.grp) });
    }
  }
  return out;
}

/** The INFO a machine adds to a poll: firmware, users, fingerprints, scans, address, …, faces in ninth place. */
export function parseInfo(info: string) {
  const f = info.split(",").map((s) => s.trim());
  const n = (i: number) => (/^\d{1,8}$/.test(f[i] ?? "") ? Number(f[i]) : null);
  if (f.length < 4 || n(1) === null) return null;
  return { firmware: f[0].replace(/[^\x20-\x7e]/g, "").slice(0, 60), users: n(1), fingers: n(2), faces: n(8) };
}
/** "DeviceType=acc,~DeviceName=F18,FirmVer=…" */
export function parseRegistry(body: string) {
  const o: Record<string, string> = {};
  for (const p of body.slice(0, 8000).split(/[,\r\n]+/)) {
    const i = p.indexOf("=");
    if (i > 0) o[p.slice(0, i).trim().replace(/^~/, "")] = p.slice(i + 1).trim().replace(/[^\x20-\x7e]/g, "").slice(0, 60);
  }
  return o;
}
