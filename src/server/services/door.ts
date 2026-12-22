import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { timeIn } from "@/lib/dates";
import { audit } from "../audit";
import { now } from "../clock";
import { safeEqual } from "../crypto";
import { withSystem, type Tx } from "../db";
import { env } from "../env";
import {
  accessOptions, attendanceOptions, commandWorked, memberCommands, parseAccessLog, parseAttlog, parseInfo, parseOperlog, parseRegistry, parseResults, timeZoneValue,
  type PauseMethod, type Scan, type Want,
} from "./door-protocol";

/** How often a machine asks for changes, in seconds. A payment reaches the door within this time. */
export const pollSeconds = () => Math.min(300, Math.max(5, Number(process.env.DOOR_POLL_SECONDS) || 30));
/** Changes sent per poll, and how long we wait for the machine to confirm them. */
const BATCH = 20;
const CONFIRM_SECONDS = 120;
export const ONLINE_SECONDS = () => Math.max(180, pollSeconds() * 4);
const MAX_BODY = 4_000_000;
/** The address people type on the machine: the gateway's plain-HTTP address. */
export const doorUrl = () => (process.env.DOOR_URL || (process.env.DOOR_DIRECT === "1" ? env.appUrl : "")).replace(/\/$/, "");

type Device = Record<string, any>;
const text = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/* ---------- who is calling ---------- */
/**
 * Calls come through our Cloudflare gateway, which proves itself with the shared secret and passes on the
 * machine's address. DOOR_DIRECT=1 also accepts machines straight away, for an ordinary Node server.
 */
export function doorCaller(h: Headers): { ip: string } | null {
  if (safeEqual(h.get("x-gateway-secret") ?? "", env.gatewaySecret)) return { ip: ip(h.get("x-device-ip")) };
  if (process.env.DOOR_DIRECT === "1") return { ip: ip(h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]) };
  return null;
}
const ip = (v: string | null | undefined) => (/^[0-9a-fA-F:.]{3,45}$/.test(v?.trim() ?? "") ? v!.trim() : "unknown");

/** Everything under /iclock/. `key` is the machine's own key when its address contains one (/d/KEY/iclock/…). */
export async function handleDevice(req: Request, path: string[], key: string | null): Promise<Response> {
  const caller = doorCaller(req.headers);
  if (!caller) return text("Not found", 404);
  const url = new URL(req.url);
  const q = (name: string) => url.searchParams.get(name) ?? url.searchParams.get(name.toLowerCase()) ?? "";
  const serial = q("SN");
  if (!/^[A-Za-z0-9_-]{4,40}$/.test(serial)) return text("REFUSED", 403);
  const what = (path[0] ?? "").toLowerCase().replace(/\.aspx$/, "");
  if (path.length !== 1 || !["cdata", "getrequest", "devicecmd", "ping", "registry", "push", "querydata", "exchange", "edata"].includes(what)) return text("Not found", 404);
  const table = q("table").toUpperCase();

  let body = "";
  if (req.method === "POST") {
    const size = Number(req.headers.get("content-length") ?? 0);
    const needed = what !== "cdata" || ["ATTLOG", "RTLOG", "TABLEDATA", "OPERLOG", "OPTIONS", ""].includes(table);
    // Photos and fingerprint data aren't wanted. Saying OK stops the machine sending them again.
    if (!needed) return text("OK");
    const raw = size > MAX_BODY ? null : await readLimited(req, MAX_BODY);
    if (raw === null) return table === "ATTLOG" || table === "RTLOG" ? text("TOO LARGE", 413) : text("OK");
    body = raw;
  }

  return withSystem(async (tx) => {
    // One conversation at a time per machine, so two calls can't send or store the same thing twice.
    const [d] = await tx`select d.*, g.timezone, g.name as gym_name from devices d join gyms g on g.id = d.gym_id where d.serial = ${serial.toUpperCase()} for update of d`;
    const keyOk = !!d && key !== null && safeEqual(key, d.doorKey);
    if (!d || !d.active || d.removedAt || (key !== null && !keyOk) || (key === null && d.keyRequired) || (d.lockedIp && d.lockedIp !== caller.ip)) return text("REFUSED", 403);
    if (keyOk && !d.pairedAt) {
      d.pairedAt = now().toISOString();
      await tx`update devices set paired_at = app_now() where id = ${d.id}`;
      await log(tx, d, "Door machine connected", `${d.name} · ${d.serial}`);
    }
    await seen(tx, d, caller.ip);
    if (!d.pairedAt) return req.method === "POST" ? text("WAIT", 503) : text("OK"); // keeps its scans until somebody at the gym confirms it

    switch (what) {
      case "getrequest": return text(await poll(tx, d, q("INFO")));
      case "devicecmd": await results(tx, d, body || url.search.slice(1)); return text("OK");
      case "registry": return text(`RegistryCode=${await register(tx, d, body)}\n`);
      case "push": return text(accessOptions({ registryCode: d.registryCode ?? "", poll: pollSeconds(), sessionId: session(d) }, false));
      case "cdata": return req.method === "GET" ? text(await handshake(tx, d, q)) : text(await upload(tx, d, table, body, q));
      default: return text("OK");
    }
  });
}

/** Stops reading as soon as a body is over the limit, whatever its header said. */
async function readLimited(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const parts: Uint8Array[] = [];
  let n = 0;
  for await (const p of req.body as unknown as AsyncIterable<Uint8Array>) {
    if ((n += p.byteLength) > max) return null;
    parts.push(p);
  }
  return Buffer.concat(parts).toString("utf8").replace(/\0/g, "");
}

const log = (tx: Tx, d: Device, action: string, detail: string) => audit({ tx, gymId: d.gymId, actor: "Door machine" }, action, detail, "device", d.id);
/** One notice at a time. "Somebody else may be using this machine's number" isn't pushed aside by lesser ones. */
async function warn(tx: Tx, d: Device, alert: string, kind: "identity" | "other" = "other") {
  if (d.alert && d.alertKind === "identity" && kind === "other") return;
  const fresh = !d.alertAt || now().getTime() - Date.parse(d.alertAt) > 86_400_000;
  if (d.alert !== alert || fresh) {
    await tx`update devices set alert = ${alert}, alert_kind = ${kind}, alert_at = app_now() where id = ${d.id}`;
    if (fresh) await log(tx, d, "Door machine needs a look", `${d.name} · ${alert}`);
    Object.assign(d, { alert, alertKind: kind, alertAt: now().toISOString() });
  }
}
async function seen(tx: Tx, d: Device, from: string) {
  await tx`update devices set last_seen_at = app_now(), last_ip = ${from} where id = ${d.id}`;
  if (!d.lastIp || d.lastIp === from) return;
  const backAgain = d.previousIp === from && d.ipChangedAt && now().getTime() - Date.parse(d.ipChangedAt) < 3_600_000;
  await tx`update devices set previous_ip = ${d.lastIp}, ip_changed_at = app_now() where id = ${d.id}`;
  d.ipChangedAt = now().toISOString();
  if (backAgain) await warn(tx, d, "Two places are using this machine's serial number at the same time. If you didn't move it, make a new key and type the new address on the machine.", "identity");
  else if (!d.keyRequired) await warn(tx, d, `The machine now calls from another internet address (${d.lastIp}, now ${from}). Normal after the gym's internet restarts. If it keeps happening, turn its key on.`, "identity");
}

/* ---------- first contact ---------- */
const session = (d: Device) => String(d.id).replace(/-/g, "").slice(0, 32);
const stamp = (v: string) => (/^\d{1,20}$/.test(v) ? v : null);
async function becomes(tx: Tx, d: Device, kind: "attendance" | "access") {
  if (d.kind === kind) return;
  const method: PauseMethod = kind === "access" ? (d.pauseMethod === "group" ? "authorize" : d.pauseMethod) : d.pauseMethod === "authorize" ? "group" : d.pauseMethod;
  await tx`update devices set kind = ${kind}, pause_method = ${method} where id = ${d.id}`;
  await forgetState(tx, d.id);
  Object.assign(d, { kind, pauseMethod: method });
}
async function handshake(tx: Tx, d: Device, q: (n: string) => string) {
  const type = q("DeviceType").toLowerCase(), version = q("pushver").replace(/[^0-9A-Za-z.]/g, "").slice(0, 20);
  // Access-control firmware says "acc", or speaks version 3 of the protocol and has never sent an attendance list.
  if (type.startsWith("acc") || (!type && version.startsWith("3.") && d.attlogStamp === "0")) await becomes(tx, d, "access");
  else if (type.startsWith("att")) await becomes(tx, d, "attendance");
  if (version) await tx`update devices set push_version = ${version} where id = ${d.id}`;
  if (d.kind === "access") return d.registryCode ? accessOptions({ registryCode: d.registryCode, poll: pollSeconds(), sessionId: session(d) }, true) : "OK";
  return attendanceOptions({ serial: q("SN"), attlogStamp: d.attlogStamp, operlogStamp: d.operlogStamp, poll: pollSeconds(), zone: timeZoneValue(d.timezone, now()) });
}
async function register(tx: Tx, d: Device, body: string) {
  const o = parseRegistry(body);
  await becomes(tx, d, (o.DeviceType ?? "acc").toLowerCase().startsWith("att") ? "attendance" : "access");
  const code = d.registryCode ?? randomBytes(12).toString("hex");
  await tx`update devices set registry_code = ${code}, model = case when model = '' then ${o.DeviceName ?? ""} else model end, firmware = ${o.FirmVer ?? d.firmware} where id = ${d.id}`;
  return code;
}

/* ---------- keeping the machine right ---------- */
/** Treats the machine as if we knew nothing about it: everyone is sent again, a batch per poll. */
export const forgetState = (tx: Tx, deviceId: string) => tx`select forget_device(${deviceId})`;

async function poll(tx: Tx, d: Device, info: string): Promise<string> {
  const i = info ? parseInfo(info) : null;
  if (i) await noteCounts(tx, d, i);
  await expire(tx, d);
  const [{ open }] = await tx`select count(distinct member_id)::int as open from device_commands where device_id = ${d.id} and status in ('queued','sent')`;
  if (open >= BATCH) return "OK";

  // Everyone whose place on the machine differs from what member_state says right now. Nothing is planned
  // ahead, so a grace period, a freeze or a 24-hour pass that ends is simply seen at the next poll.
  const rows = await tx`
    select * from (
      select m.id, m.code, m.name, dm.state, dm.fails, dm.fail_want, dm.retry_at,
        case when s.status = 'archived' then 'removed' when s.access then 'enabled' else 'paused' end as want, dm.synced_name
      from members m
      join member_state s on s.member_id = m.id
      left join device_members dm on dm.member_id = m.id and dm.device_id = ${d.id}
      where m.gym_id = ${d.gymId}
    ) x
    where (x.state is distinct from x.want or (x.want <> 'removed' and x.synced_name is distinct from x.name and not (x.want = 'paused' and ${d.pauseMethod === "delete"})))
      and (x.retry_at is null or x.retry_at <= app_now() or x.fail_want is distinct from x.want)
      and not exists (select 1 from device_commands c where c.device_id = ${d.id} and c.member_id = x.id and c.status in ('queued','sent'))
    order by case when x.state = 'paused' and x.want = 'enabled' then 0 when x.state = 'enabled' and x.want <> 'enabled' then 1 when x.want <> 'enabled' then 2 else 3 end, x.code
    limit ${BATCH - open}`;
  if (!rows.length) return "OK";

  const list = rows.flatMap((m, i) => {
    const batch = randomUUID();
    return memberCommands(d as any, { code: m.code, name: m.name }, m.want as Want).map((command, k) => ({ n: i * 10 + k, batch, member_id: m.id, command, target_state: m.want, member_name: m.name }));
  });
  const sent = await tx`
    insert into device_commands (gym_id, device_id, member_id, command, target_state, batch, member_name, status, attempts, created_at, sent_at)
    select ${d.gymId}, ${d.id}, v.member_id, v.command, v.target_state, v.batch, v.member_name, 'sent', 1, app_now(), app_now()
    from jsonb_to_recordset(${tx.json(list as any)}) as v(n int, batch uuid, member_id uuid, command text, target_state text, member_name text)
    order by v.n returning id, command`;
  return [...sent].sort((a, b) => a.id - b.id).map((c) => `C:${c.id}:${c.command}\n`).join("");
}

/** Commands the machine never answered are dropped, and made again from what is true by then. */
async function expire(tx: Tx, d: Device) {
  const old = await tx`
    update device_commands set status = 'dropped' where device_id = ${d.id} and status in ('queued','sent')
      and batch in (select batch from device_commands where device_id = ${d.id} and status in ('queued','sent') and sent_at < app_now() - make_interval(secs => ${CONFIRM_SECONDS}))
    returning member_id, target_state`;
  if (!old.length) return;
  const people = new Map(old.map((o) => [o.memberId as string, o.targetState as string]));
  for (const [member, want] of people) await failed(tx, d, member, want, null);
  const [{ n }] = await tx`select count(*)::int as n from device_members where device_id = ${d.id} and fails >= 3 and last_code is null`;
  if (n >= 3) await warn(tx, d, "The machine takes changes but doesn't confirm them. Check on the machine that a paused member really is stopped.");
}
/** First two failures are tried again at once, then after 2, 4, 8 … minutes, at most every 6 hours. */
const failed = (tx: Tx, d: Device, member: string, want: string, code: number | null) => tx`
  insert into device_members as x (device_id, gym_id, member_id, state, fails, fail_want, last_code, updated_at) values (${d.id}, ${d.gymId}, ${member}, 'unknown', 1, ${want}, ${code}, app_now())
  on conflict (device_id, member_id) do update set fails = case when x.fail_want = ${want} then x.fails + 1 else 1 end, fail_want = ${want}, last_code = ${code}, updated_at = app_now(),
    retry_at = case when x.fail_want = ${want} and x.fails >= 2 then app_now() + least(interval '6 hours', interval '1 minute' * power(2, least(x.fails, 12) - 1)) end`;

async function results(tx: Tx, d: Device, body: string) {
  const list = parseResults(body);
  if (!list.length) return;
  // Only this machine's own commands count, whatever numbers it reports.
  const mine = await tx`select id, member_id, command, target_state, batch, member_name from device_commands
    where device_id = ${d.id} and status in ('sent','dropped') and id in ${tx(list.map((r) => r.id))} order by id`;
  const code = new Map(list.map((r) => [r.id, r.code]));
  for (const c of mine) {
    const ok = commandWorked(c.command, code.get(c.id)!);
    await tx`update device_commands set status = ${ok ? "done" : "failed"}, return_code = ${code.get(c.id)!}, done_at = app_now() where id = ${c.id}`;
    if (!c.memberId) continue;
    const [b] = await tx`select count(*) filter (where status <> 'done')::int as waiting, not exists (
        select 1 from device_commands n where n.device_id = ${d.id} and n.member_id = ${c.memberId} and n.id > ${c.id} and n.batch <> ${c.batch}) as newest
      from device_commands where batch = ${c.batch}`;
    if (!b.newest) continue; // a later command for this person decides
    if (!ok) await failed(tx, d, c.memberId, c.targetState, code.get(c.id)!);
    else if (b.waiting === 0) await tx`
      insert into device_members (device_id, gym_id, member_id, state, synced_name, updated_at) values (${d.id}, ${d.gymId}, ${c.memberId}, ${c.targetState}, ${c.memberName}, app_now())
      on conflict (device_id, member_id) do update set state = excluded.state, synced_name = excluded.synced_name, fails = 0, retry_at = null, fail_want = null, last_code = null, updated_at = app_now()`;
  }
}

/** A machine that suddenly has fewer people than we put on it was probably reset or swapped. */
async function noteCounts(tx: Tx, d: Device, i: NonNullable<ReturnType<typeof parseInfo>>) {
  // Without a key, a count from an address we only just met may come from somebody else's machine.
  if (!d.keyRequired && d.ipChangedAt && now().getTime() - Date.parse(d.ipChangedAt) < 3_600_000) return;
  await tx`update devices set firmware = ${i.firmware || d.firmware}, user_count = ${i.users}, finger_count = ${i.fingers}, face_count = ${i.faces} where id = ${d.id}`;
  const [r] = await tx`select count(*) filter (where state = 'enabled' or (state = 'paused' and ${d.pauseMethod !== "delete"}))::int as believed,
    exists (select 1 from device_commands where device_id = ${d.id} and status in ('queued','sent')) as busy from device_members where device_id = ${d.id}`;
  if (r.busy || i.users! >= r.believed || (d.checkedResetAt && now().getTime() - Date.parse(d.checkedResetAt) < 6 * 3_600_000)) return;
  await tx`update devices set checked_reset_at = app_now() where id = ${d.id}`;
  await forgetState(tx, d.id);
  await warn(tx, d, `The machine has ${i.users} people but should have ${r.believed}. It may have been reset, so everyone is being sent again. Members without a fingerprint on it need to enrol again.`);
}

/* ---------- what the machine sends us ---------- */
async function upload(tx: Tx, d: Device, table: string, body: string, q: (n: string) => string): Promise<string> {
  if (table === "ATTLOG") {
    if (d.kind === "access" && !d.registryCode) await becomes(tx, d, "attendance"); // only attendance firmware sends this
    const n = await storeScans(tx, d, parseAttlog(body, d.timezone, now()));
    if (stamp(q("Stamp"))) await tx`update devices set attlog_stamp = ${q("Stamp")} where id = ${d.id}`;
    return `OK: ${n}`;
  }
  if (table === "RTLOG") { await storeScans(tx, d, parseAccessLog(body, d.timezone, now())); return "OK"; }
  if (table === "TABLEDATA") {
    const name = q("tablename").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 40);
    if (name === "transaction") await storeScans(tx, d, parseAccessLog(body, d.timezone, now()));
    return `${name || "OK"}=${/^\d{1,7}$/.test(q("count")) ? q("count") : body.split(/\r?\n/).filter((l) => l.trim()).length}`;
  }
  if (table === "OPERLOG") {
    const o = parseOperlog(body, d.timezone, d.createdAt);
    if (o.wiped) {
      await forgetState(tx, d.id);
      await warn(tx, d, "Somebody cleared the machine's memory or reset it. Everyone is being sent again; fingerprints need enrolling again.");
    } else if (o.changed.length) {
      const gone = await tx`update device_members dm set state = 'unknown', fails = 0, retry_at = null from members m
        where m.id = dm.member_id and m.gym_id = ${d.gymId} and m.code in ${tx(o.changed)} and dm.device_id = ${d.id}
          and (dm.state = 'enabled' or (dm.state = 'paused' and ${d.pauseMethod !== "delete"})) returning dm.member_id`;
      if (gone.length) await warn(tx, d, "Somebody deleted a member on the machine itself. GymDost puts them back, but their fingerprint has to be enrolled again.");
    }
    // The machine shows us its own copy of a person: does the pause we sent really stand there?
    if (o.users.length && d.pauseMethod === "group" && d.kind === "attendance") {
      const wrong = await tx`
        update device_members dm set state = 'unknown', updated_at = app_now() from members m, jsonb_to_recordset(${tx.json(o.users.slice(0, 5000) as any)}) as v(code int, "group" int)
        where m.gym_id = ${d.gymId} and m.code = v.code and dm.member_id = m.id and dm.device_id = ${d.id} and dm.state in ('enabled','paused')
          and v."group" <> case dm.state when 'paused' then ${d.pauseGroup}::int else 1 end and dm.updated_at < app_now() - interval '10 minutes'
        returning m.name, dm.member_id`;
      if (wrong.length) await warn(tx, d, `The machine shows ${wrong[0].name}${wrong.length > 1 ? ` and ${wrong.length - 1} more` : ""} in another access group than GymDost set. If this comes back, pausing by group doesn't work on this machine: choose another way.`);
    }
    if (stamp(q("OpStamp") || q("Stamp"))) await tx`update devices set operlog_stamp = ${q("OpStamp") || q("Stamp")} where id = ${d.id}`;
    return `OK: ${body.split(/\r?\n/).filter((l) => l.trim()).length}`;
  }
  if (table === "OPTIONS") {
    const o = parseRegistry(body);
    await tx`update devices set model = case when model = '' then ${(o.DeviceName ?? "").slice(0, 60)} else model end, firmware = ${o.FWVersion || o.FirmVer || d.firmware} where id = ${d.id}`;
  }
  return "OK";
}

/** Stores each scan once. Who gets in is judged for the moment of the scan, also when it arrives hours later. */
async function storeScans(tx: Tx, d: Device, { scans, bad }: { scans: Scan[]; bad: number }) {
  if (bad) console.warn(`[door] ${d.serial}: ${bad} lines couldn't be read`);
  // Scans from before the machine was added belong to whatever it did earlier, perhaps at another gym.
  const added = new Date(Date.parse(d.createdAt) - 60_000).toISOString();
  const kept = scans.filter((s) => s.clockWrong || s.at >= added);
  if (kept.some((s) => s.clockWrong)) await warn(tx, d, `The machine's clock is wrong: it said ${kept.findLast((s) => s.clockWrong)!.time}, but the time was ${timeIn(d.timezone, now())}. Set the date and time on the machine, then restart it.`);
  if (kept.length) await tx`
    insert into checkins (gym_id, member_id, device_id, code, at, device_time, method, result, reason, let_in, created_at)
    select ${d.gymId}, m.id, ${d.id}, v.code, v.at, v.time, v.method,
      case when m.id is null then 'unknown' when v.refused or not a.access then 'blocked' else 'allowed' end,
      case when m.id is null then null when a.access and v.refused then 'Refused by the machine' else a.access_reason end,
      case when m.id is null or (a.access and not v.refused) then null else coalesce(v.opened, coalesce(dm.state, 'unknown') not in ('paused','removed')) end, app_now()
    from jsonb_to_recordset(${tx.json(kept as any)}) as v(code text, "at" timestamptz, "time" text, method text, refused boolean, opened boolean)
    left join members m on m.gym_id = ${d.gymId} and m.code::text = v.code
    left join device_members dm on dm.device_id = ${d.id} and dm.member_id = m.id
    left join lateral access_at(m.id, v.at) a on true
    on conflict do nothing`;
  if (scans.length) await tx`update devices set last_scan_at = greatest(coalesce(last_scan_at, '2000-01-01'), ${scans.reduce((a, s) => (s.at > a ? s.at : a), "2000-01-01T00:00:00.000Z")}::timestamptz) where id = ${d.id}`;
  return scans.length + bad;
}
