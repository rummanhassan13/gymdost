import "server-only";
import { randomInt } from "node:crypto";
import type { DoorDevice } from "@/lib/door";
import { audit } from "../audit";
import { clientIp } from "../auth";
import { now } from "../clock";
import { withSystem, type Tx } from "../db";
import { requirePlanFeature } from "./billing";
import { AppError, notFound } from "../errors";
import type { GymCtx } from "../http";
import { doorUrl, forgetState, ONLINE_SECONDS } from "./door";

/** The gym's door machines as the attendance page shows them. The address and key are for owners and managers. */
export async function listDevices(c: Pick<GymCtx, "tx" | "gymId" | "role">): Promise<DoorDevice[]> {
  const boss = c.role === "owner" || c.role === "manager";
  const rows = await c.tx`
    select d.id, d.name, d.model, d.serial, d.kind, d.pause_method, d.pause_group, d.active, d.firmware, d.last_seen_at, d.last_scan_at, d.paired_at, d.key_required,
      d.door_key, d.alert, d.alert_at, d.last_ip, d.locked_ip, d.ip_changed_at, d.user_count, d.finger_count, d.face_count,
      coalesce(d.last_seen_at > app_now() - make_interval(secs => ${ONLINE_SECONDS()}), false) as online,
      (select count(*)::int from device_members x where x.device_id = d.id and x.state in ('enabled','paused')) as members,
      (select count(*)::int from device_members x where x.device_id = d.id and x.state = 'paused') as paused,
      (select count(*)::int from members m join member_state s on s.member_id = m.id left join device_members x on x.member_id = m.id and x.device_id = d.id
        where s.status <> 'archived' and (x.state is distinct from case when s.access then 'enabled' else 'paused' end)) as waiting,
      (select count(*)::int from device_members x where x.device_id = d.id and x.fails >= 3) as failing,
      (select mode() within group (order by x.last_code) from device_members x where x.device_id = d.id and x.fails >= 3) as fail_code
    from devices d where d.removed_at is null order by d.created_at`;
  const url = doorUrl();
  return rows.map(({ doorKey, lastIp, lockedIp, ipChangedAt, ...d }) => ({
    ...d, ...(boss ? { lastIp, lockedIp, ipChangedAt, address: url && `${url}${d.keyRequired ? `/d/${doorKey}` : ""}` } : {}),
  })) as unknown as DoorDevice[];
}

const serialRule = /^[A-Za-z0-9_-]{4,40}$/;
export async function addDevice(c: GymCtx, b: { serial: string; name: string }) {
  const serial = b.serial.replace(/\s+/g, "").toUpperCase();
  if (!serialRule.test(serial)) throw new AppError("bad_serial", "The serial number is 4 to 40 letters and digits. It's on the sticker and under Menu → System info on the machine.");
  await requirePlanFeature(c.tx, c.gymId, "door");
  const id = await withSystem(async (tx) => {
    const [other] = await tx`select id, gym_id, paired_at, active, name from devices where upper(serial) = ${serial} for update`;
    if (other?.gymId === c.gymId) throw new AppError("duplicate", `This machine is already on your list as ${other.name}.`, 409);
    // A serial somebody only typed in proves nothing. Whoever really connects the machine keeps it.
    if (other && other.pairedAt) throw new AppError("taken", "This machine is connected to another gym's account. If you bought it used, ask them to remove it, or contact GymDost.", 409);
    if (other) await tx`delete from devices where id = ${other.id}`;
    const [d] = await tx`insert into devices (gym_id, name, serial, created_at) values (${c.gymId}, ${b.name || "Door"}, ${serial}, app_now()) returning id`;
    return d.id as string;
  }).catch((e) => { if (e?.code === "23505") throw new AppError("duplicate", "This machine is already registered.", 409); throw e; });
  await audit(c, "Added door machine", `${b.name || "Door"} · ${serial}`, "device", id);
  return { id };
}

export interface DeviceChanges { name?: string; pauseMethod?: "group" | "authorize" | "delete"; pauseGroup?: number; active?: boolean; keyRequired?: boolean; lockIp?: boolean }
async function own(tx: Tx, id: string) {
  const [d] = await tx`select * from devices where id = ${id} and removed_at is null`;
  if (!d) throw notFound("Machine");
  return d;
}
/** Changes a machine's settings. Row-level security limits this to the gym's owner and managers. */
export async function changeDevice(c: GymCtx, id: string, b: DeviceChanges) {
  const d = await own(c.tx, id);
  const set: Record<string, unknown> = {}, said: string[] = [];
  const put = (k: string, v: unknown, line: string) => { if (d[k] !== v) { set[k] = v; said.push(line); } };
  if (b.name !== undefined) put("name", b.name, `renamed to ${b.name}`);
  if (b.pauseMethod !== undefined) {
    if (d.kind === "access" && b.pauseMethod === "group") throw new AppError("method", "This is an access-control machine: it uses door permissions, not groups.");
    if (d.kind === "attendance" && b.pauseMethod === "authorize" && d.lastSeenAt) throw new AppError("method", "This machine runs attendance firmware, which has no door permissions. Use the group way.");
    put("pauseMethod", b.pauseMethod, `pauses members by: ${b.pauseMethod}`);
  }
  if (b.pauseGroup !== undefined) put("pauseGroup", b.pauseGroup, `pause group ${b.pauseGroup}`);
  if (b.active && !d.active) await requirePlanFeature(c.tx, c.gymId, "door");
  if (b.active !== undefined) put("active", b.active, b.active ? "turned on" : "turned off");
  if (b.keyRequired !== undefined) put("keyRequired", b.keyRequired, b.keyRequired ? "key turned on" : "key turned off");
  if (b.lockIp !== undefined) {
    if (b.lockIp && (!d.lastIp || d.lastIp === "unknown")) throw new AppError("no_ip", "The machine hasn't connected yet.");
    put("lockedIp", b.lockIp ? d.lastIp : null, b.lockIp ? `only from ${d.lastIp}` : "from any internet address");
  }
  if (!said.length) return;
  await c.tx`update devices set ${c.tx(set as any)} where id = ${id}`;
  if (set.pauseMethod || set.pauseGroup) await forgetState(c.tx, id); // written again for everyone, the new way
  await audit(c, "Changed door machine", `${d.name} · ${said.join(", ")}`, "device", id);
}

export type DeviceAction = "confirm" | "sync" | "newKey" | "dismiss" | "remove";
export async function deviceAction(c: GymCtx, id: string, action: DeviceAction) {
  const d = await own(c.tx, id);
  if (action === "confirm") {
    // Only for machines without a key in their address. The proof is being on the same internet connection as the machine.
    if (d.pairedAt) return;
    if (d.keyRequired) throw new AppError("key", "This machine connects by itself once its address, with the key, is typed in.");
    if (!d.lastSeenAt || now().getTime() - Date.parse(d.lastSeenAt) > ONLINE_SECONDS() * 1000) throw new AppError("not_seen", "The machine isn't calling yet. Check its server address and internet, then try again.");
    if ((await clientIp()) !== d.lastIp) throw new AppError("other_network", "To confirm it's really your machine, open this page on the same internet connection as the machine, usually the gym's Wi-Fi, and press again.");
    await c.tx`update devices set paired_at = app_now(), alert = null where id = ${id}`;
    await audit(c, "Confirmed door machine", `${d.name} · ${d.serial}`, "device", id);
  } else if (action === "sync") {
    await forgetState(c.tx, id);
    await audit(c, "Sent everyone to the door machine again", d.name, "device", id);
  } else if (action === "newKey") {
    const key = String(randomInt(0, 1e10)).padStart(10, "0");
    await c.tx`update devices set door_key = ${key}, key_required = true, alert = null where id = ${id}`;
    await audit(c, "Made a new key for the door machine", `${d.name} · the old address stops working`, "device", id);
  } else if (action === "dismiss") {
    await c.tx`update devices set alert = null where id = ${id}`;
  } else {
    // The history stays; the serial number is free for whoever uses the machine next.
    await c.tx`update devices set active = false, removed_at = app_now(), serial = ${`old-${String(d.id).slice(0, 8)}-${d.serial}`.slice(0, 40)} where id = ${id}`;
    await audit(c, "Removed door machine", `${d.name} · ${d.serial}`, "device", id);
  }
}
