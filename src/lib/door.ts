/** Shapes for the door and check-in screens. */
export type PauseMethod = "group" | "authorize" | "delete";
export interface DoorDevice {
  id: string; name: string; model: string; serial: string; kind: "attendance" | "access"; pauseMethod: PauseMethod; pauseGroup: number; active: boolean; firmware: string;
  online: boolean; lastSeenAt: string | null; lastScanAt: string | null; pairedAt: string | null; keyRequired: boolean; alert: string | null; alertAt: string | null;
  userCount: number | null; fingerCount: number | null; faceCount: number | null;
  members: number; paused: number; waiting: number; failing: number; failCode: number | null;
  /** Owners and managers only. */
  address?: string; lastIp?: string | null; lockedIp?: string | null; ipChangedAt?: string | null;
}
export type CheckinMethod = "fingerprint" | "face" | "card" | "pin" | "qr" | "desk";
export interface Checkin {
  id: string; at: string; method: CheckinMethod; result: "allowed" | "blocked" | "unknown"; reason: string | null;
  /** The machine had no pause for them yet, so the door may have opened. */
  letIn: boolean | null;
  code: string | null; memberId: string | null; memberName: string | null; memberCode: number | null; deviceName: string | null;
}
export interface AttendanceDay {
  date: string; items: Checkin[]; more: boolean;
  counts: { people: number; allowed: number; blocked: number; unknown: number; hours: number[] };
}
/** What the entrance screen shows after a QR check-in. */
export interface EntranceResult { ok: boolean; name: string; gym: string; reason: string | null; at: string; now: string; repeat: boolean; timezone: string }

export const METHOD_NAME: Record<CheckinMethod, string> = { fingerprint: "Fingerprint", face: "Face", card: "Card", pin: "PIN", qr: "QR code", desk: "Front desk" };
export const PAUSE_NAME: Record<PauseMethod, string> = { group: "Move to a group without access", authorize: "Take away the door permission", delete: "Delete from the machine" };
/** What a machine's refusal code means, for the people who have to fix it. */
export const codeMeaning = (code: number | null) =>
  code === null ? "the machine didn't answer" : ({ [-1]: "not supported by this machine", [-1002]: "the machine didn't understand the command", [-1004]: "this machine has no such feature" } as Record<number, string>)[code] ?? `code ${code}`;
