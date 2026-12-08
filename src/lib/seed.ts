import { addDays, addMonths, isoDate, parseDate, startOfDay } from "./format";
import { memberStatus, shouldHaveAccess } from "./status";
import type {
  AuditEntry,
  Checkin,
  InboxItem,
  Lang,
  Member,
  MessageLog,
  PayMethod,
  Payment,
  Plan,
  Settings,
  Staff,
} from "./types";

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MALE = [
  "Ali", "Bilal", "Hamza", "Usman", "Hassan", "Ahmed", "Zain", "Faisal", "Saad", "Omer", "Fahad", "Talha", "Haris",
  "Danish", "Shahzaib", "Waleed", "Arslan", "Kamran", "Imran", "Junaid", "Adeel", "Asad", "Moiz", "Rehan", "Taimoor",
  "Shoaib", "Noman", "Sohail", "Waqas", "Yasir", "Abdullah", "Hammad", "Raheel", "Salman", "Umair",
];
const FEMALE = [
  "Ayesha", "Fatima", "Sana", "Hira", "Mahnoor", "Zara", "Amna", "Iqra", "Maryam", "Rabia", "Sidra", "Anum", "Komal",
  "Mehwish", "Nimra", "Aiman", "Laiba", "Hafsa", "Areeba", "Saba",
];
const LAST = [
  "Raza", "Khan", "Ahmed", "Malik", "Butt", "Chaudhry", "Qureshi", "Sheikh", "Javed", "Iqbal", "Hussain", "Riaz",
  "Mirza", "Shah", "Abbasi", "Siddiqui", "Akhtar", "Rana", "Anwar", "Haider", "Tariq", "Mehmood", "Saleem", "Nawaz",
  "Aslam", "Farooq", "Ghani", "Zafar",
];

export const PLANS: Plan[] = [
  { id: "std", name: "Monthly — Gym", price: 5000, months: 1 },
  { id: "cardio", name: "Monthly — Gym + Cardio", price: 6500, months: 1 },
  { id: "student", name: "Student monthly", price: 3500, months: 1 },
  { id: "ladies", name: "Ladies timing monthly", price: 4500, months: 1 },
  { id: "quarter", name: "Quarterly — Gym", price: 13500, months: 3 },
];

export const STAFF_SEED: Staff[] = [
  { id: "s1", name: "Kashif Mehmood", role: "Owner", phone: "+923004561201", twoStep: true, lastActive: "" },
  { id: "s2", name: "Nadia Pervez", role: "Manager", phone: "+923214561202", twoStep: true, lastActive: "" },
  { id: "s3", name: "Usman Ali", role: "Receptionist", phone: "+923334561203", twoStep: false, lastActive: "" },
  { id: "s4", name: "Sana Iqbal", role: "Receptionist", phone: "+923454561204", twoStep: false, lastActive: "" },
  { id: "s5", name: "Faisal Rana", role: "Trainer", phone: "+923124561205", twoStep: false, lastActive: "" },
];

export interface SeedData {
  seededOn: string;
  plans: Plan[];
  members: Member[];
  payments: Payment[];
  inbox: InboxItem[];
  checkins: Checkin[];
  messages: MessageLog[];
  audit: AuditEntry[];
  staff: Staff[];
  settings: Settings;
}

export function makeSeed(now = new Date()): SeedData {
  const today = startOfDay(now);
  const todayIso = isoDate(today);
  const r = rng(Number(todayIso.replace(/-/g, "")));
  const pick = <T,>(arr: T[]) => arr[Math.floor(r() * arr.length)];
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));

  const settings: Settings = {
    gymName: "Iron Republic Fitness",
    area: "Johar Town, Lahore",
    raastId: "0321-1234567",
    ownerName: "Kashif Mehmood",
    ownerPhone: "+923004561201",
    waMode: "shared",
    ownNumberStatus: "not_connected",
    sharedNumberStatus: "approved",
    defaultLang: "roman",
    rules: { daysBefore: 3, onDay: true, daysAfter: 2 },
    graceDays: 3,
    device: {
      model: "ZKTeco SpeedFace (ADMS push)",
      serial: "CKJX2214501877",
      status: "online",
      lastSeen: new Date(now.getTime() - 40_000).toISOString(),
      firmware: "ZAM180-NF-Ver 6.7.1",
    },
    dailySummary: true,
    dailySummaryTime: "22:00",
  };

  // Renewal offsets (days from today) shaped like a real mid-size gym
  const offsets: number[] = [];
  const push = (n: number, a: number, b: number) => {
    for (let i = 0; i < n; i++) offsets.push(int(a, b));
  };
  push(6, 0, 0); // due today
  push(22, 1, 7); // due this week
  push(84, 8, 30); // active
  push(9, -3, -1); // overdue inside grace
  push(8, -25, -4); // overdue, access paused
  push(12, -75, -31); // lapsed (win-back list)
  const N = offsets.length + 4; // + frozen

  const usedNames = new Set<string>();
  const members: Member[] = [];
  for (let i = 0; i < N; i++) {
    const female = r() < 0.27;
    let name = "";
    do {
      name = `${pick(female ? FEMALE : MALE)} ${pick(LAST)}`;
    } while (usedNames.has(name));
    usedNames.add(name);

    const planId = female
      ? r() < 0.55
        ? "ladies"
        : pick(["std", "cardio", "student"])
      : r() < 0.12
        ? "quarter"
        : pick(["std", "std", "std", "cardio", "student"]);
    const plan = PLANS.find((p) => p.id === planId)!;

    const frozen = i >= offsets.length;
    const off = frozen ? int(3, 20) : offsets[i];
    const renewal = isoDate(addDays(today, off));
    const cycles = int(1, 14);
    const joinDate = addMonths(renewal, -plan.months * cycles);

    const lang: Lang = r() < 0.55 ? "roman" : r() < 0.6 ? "ur" : "en";
    members.push({
      id: `m${String(i + 1).padStart(3, "0")}`,
      code: String(1001 + i),
      name,
      phone: `+923${int(0, 4)}${int(0, 9)}${String(int(1000000, 9999999))}`,
      gender: female ? "F" : "M",
      planId,
      joinDate,
      renewalDate: renewal,
      frozenUntil: frozen ? isoDate(addDays(today, int(4, 18))) : undefined,
      optIn: r() > 0.04,
      lang,
      visits30: 0,
      deviceEnabled: true,
      notes: frozen ? "Freeze requested: travelling" : undefined,
    });
  }

  // Payments: up to the last 4 cycles per member
  const payments: Payment[] = [];
  const methods: PayMethod[] = ["cash", "cash", "cash", "raast", "raast", "wallet", "wallet", "bank"];
  const deskStaff = ["Usman Ali", "Usman Ali", "Sana Iqbal", "Nadia Pervez"];
  for (const m of members) {
    const plan = PLANS.find((p) => p.id === m.planId)!;
    let periodTo = m.renewalDate;
    for (let c = 0; c < 4; c++) {
      const periodFrom = addMonths(periodTo, -plan.months);
      if (parseDate(periodFrom) < parseDate(m.joinDate)) break;
      const late = r() < 0.35 ? int(1, 4) : r() < 0.3 ? -int(1, 2) : 0;
      const at = addDays(parseDate(periodFrom), late);
      if (at > now) {
        periodTo = periodFrom;
        continue;
      }
      at.setHours(int(7, 22), int(0, 59));
      if (at > now) at.setTime(now.getTime() - int(30, 600) * 60_000);
      const method = pick(methods);
      payments.push({
        id: `p_${m.id}_${c}`,
        memberId: m.id,
        amount: plan.price,
        method,
        ref: method === "cash" ? undefined : `${method === "raast" ? "RST" : method === "wallet" ? "WLT" : "IBF"}${int(10000000, 99999999)}`,
        at: at.toISOString(),
        recordedBy: method === "cash" ? pick(deskStaff) : "GymDost inbox",
        source: method === "cash" ? "desk" : "inbox",
        status: "confirmed",
        periodFrom,
        periodTo,
      });
      periodTo = periodFrom;
    }
  }
  // One reversed cash entry, so the audit trail shows how reversals look
  const rev = payments.find((p) => p.method === "cash" && parseDate(p.at) > addDays(today, -12));
  if (rev) {
    payments.push({
      ...rev,
      id: `${rev.id}_dup`,
      at: new Date(new Date(rev.at).getTime() + 5 * 60_000).toISOString(),
      status: "reversed",
      reverseReason: "Entered twice by mistake",
    });
  }

  // Device state follows the access rule
  for (const m of members) m.deviceEnabled = shouldHaveAccess(m, settings.graceDays, now);

  // Check-ins: last 30 days
  const checkins: Checkin[] = [];
  const hourWeights = [0, 0, 0, 0, 0, 1, 6, 9, 7, 4, 2, 1, 1, 1, 1, 2, 3, 5, 9, 11, 10, 7, 3, 1];
  const weightedHour = () => {
    const total = hourWeights.reduce((a, b) => a + b, 0);
    let x = r() * total;
    for (let h = 0; h < 24; h++) {
      x -= hourWeights[h];
      if (x <= 0) return h;
    }
    return 19;
  };
  for (const m of members) {
    const st = memberStatus(m, now);
    if (st === "lapsed" || st === "frozen") continue;
    const regular = r();
    const freq = regular > 0.75 ? 0.75 : regular > 0.35 ? 0.5 : 0.18; // a few are drifting away
    const preferred = weightedHour();
    for (let d = 29; d >= 0; d--) {
      const day = addDays(today, -d);
      if (day < parseDate(m.joinDate)) continue;
      // members with expired access stop coming after their grace period
      const daysPastDue = (day.getTime() - parseDate(m.renewalDate).getTime()) / 86_400_000;
      if (daysPastDue > settings.graceDays) continue;
      if (r() > freq) continue;
      const h = Math.min(23, Math.max(5, preferred + int(-1, 1)));
      const at = new Date(day);
      at.setHours(h, int(0, 59));
      if (at > now) continue;
      checkins.push({ id: `c_${m.id}_${d}`, memberId: m.id, at: at.toISOString(), method: r() < 0.92 ? "fingerprint" : "qr", result: "allowed" });
    }
  }
  // Blocked attempts by members past grace
  for (const m of members.filter((x) => !x.deviceEnabled && memberStatus(x, now) === "overdue").slice(0, 4)) {
    const at = addDays(today, -int(0, 2));
    at.setHours(int(18, 21), int(0, 59));
    if (at < now)
      checkins.push({ id: `cb_${m.id}`, memberId: m.id, at: at.toISOString(), method: "fingerprint", result: "blocked", reason: "Fee overdue beyond grace period" });
  }
  checkins.sort((a, b) => a.at.localeCompare(b.at));
  for (const m of members) {
    const mine = checkins.filter((c) => c.memberId === m.id && c.result === "allowed");
    m.visits30 = mine.length;
    m.lastVisit = mine.at(-1)?.at;
  }

  // Payment inbox
  const byStatus = (s: string) => members.filter((m) => memberStatus(m, now) === s);
  const priceOf = (m: Member) => PLANS.find((p) => p.id === m.planId)!.price;
  const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000).toISOString();
  const dueToday = byStatus("due_today");
  const overdue = byStatus("overdue").filter((m) => m.deviceEnabled);
  const soon = byStatus("due_soon");
  const someConfirmedRaast =
    payments.find((p) => p.method === "raast" && p.status === "confirmed" && p.ref && memberStatus(members.find((m) => m.id === p.memberId)!, now) === "active") ??
    payments.find((p) => p.method === "raast" && p.ref)!;
  const dupMember = members.find((m) => m.id === someConfirmedRaast.memberId)!;
  const inbox: InboxItem[] = [];
  const mk = (
    m: Member | undefined,
    o: Partial<InboxItem> & { amount: number; kind: InboxItem["receipt"]["kind"]; mins: number; paidMins?: number },
  ): InboxItem => ({
    id: `i${inbox.length + 1}`,
    fromPhone: o.fromPhone ?? m?.phone ?? "",
    fromName: o.fromName ?? m?.name ?? "",
    receivedAt: minutesAgo(o.mins),
    memberId: m?.id,
    matchReason: o.matchReason,
    receipt: {
      kind: o.kind,
      amount: o.amount,
      paidOn: minutesAgo(o.paidMins ?? o.mins + 2),
      txnId: o.receipt?.txnId ?? `${o.kind === "Raast transfer" ? "RST" : o.kind === "Mobile wallet" ? "WLT" : "IBF"}${int(10000000, 99999999)}`,
      senderName: o.receipt?.senderName ?? m?.name.toUpperCase() ?? "",
      toAccount: `${settings.gymName} · Raast ${settings.raastId}`,
    },
    confidence: o.confidence ?? 0.95,
    flags: o.flags ?? [],
    status: "pending",
  });
  if (dueToday[0]) inbox.push(mk(dueToday[0], { kind: "Raast transfer", amount: priceOf(dueToday[0]), mins: 6, confidence: 0.97, matchReason: "Sent from the member's registered number. Amount matches their plan." }));
  if (overdue[0]) inbox.push(mk(overdue[0], { kind: "Mobile wallet", amount: priceOf(overdue[0]), mins: 23, confidence: 0.94, matchReason: "Sent from the member's registered number. Amount matches their plan." }));
  const cardioDue = soon.find((m) => m.planId === "cardio") ?? soon[0];
  if (cardioDue) inbox.push(mk(cardioDue, { kind: "Bank transfer (IBFT)", amount: priceOf(cardioDue) - 1500, mins: 41, confidence: 0.82, flags: ["amount_mismatch"], matchReason: "Sent from the member's registered number, but the amount is lower than their plan fee." }));
  inbox.push(
    mk(dupMember, {
      kind: "Raast transfer",
      amount: someConfirmedRaast.amount,
      mins: 58,
      paidMins: Math.round((now.getTime() - new Date(someConfirmedRaast.at).getTime()) / 60_000),
      confidence: 0.9,
      flags: ["duplicate", "old_date"],
      receipt: { txnId: someConfirmedRaast.ref!, kind: "Raast transfer", amount: someConfirmedRaast.amount, paidOn: someConfirmedRaast.at, senderName: dupMember.name.toUpperCase(), toAccount: "" },
      matchReason: "This transaction ID was already used for a confirmed payment.",
    }),
  );
  const spouse = soon[2] ?? soon[1];
  if (spouse)
    inbox.push(
      mk(spouse, {
        kind: "Mobile wallet",
        amount: priceOf(spouse),
        mins: 95,
        fromPhone: `+92301${int(1000000, 9999999)}`,
        fromName: "Unknown number",
        confidence: 0.63,
        flags: ["unknown_number"],
        receipt: { txnId: `WLT${int(10000000, 99999999)}`, kind: "Mobile wallet", amount: priceOf(spouse), paidOn: minutesAgo(97), senderName: `${spouse.name.split(" ")[1].toUpperCase()} FAMILY ACCOUNT`, toAccount: "" },
        matchReason: `Number isn't registered. Matched on the surname and a ${priceOf(spouse).toLocaleString()} fee due ${spouse.renewalDate}.`,
      }),
    );
  if (soon[3]) inbox.push(mk(soon[3], { kind: "Raast transfer", amount: priceOf(soon[3]), mins: 140, confidence: 0.96, matchReason: "Sent from the member's registered number. Amount matches their plan." }));
  for (const it of inbox) if (!it.receipt.toAccount) it.receipt.toAccount = `${settings.gymName} · Raast ${settings.raastId}`;

  // Message log: last 10 days of reminders
  const messages: MessageLog[] = [];
  const channelFor = (): MessageLog["channel"] => "shared";
  for (const m of members) {
    const d = Math.round((parseDate(m.renewalDate).getTime() - today.getTime()) / 86_400_000);
    const sends: { key: MessageLog["template"]; daysAgo: number }[] = [];
    if (d >= 0 && d <= settings.rules.daysBefore) sends.push({ key: "before", daysAgo: settings.rules.daysBefore - d });
    if (d < 0 && d >= -10) {
      sends.push({ key: "before", daysAgo: settings.rules.daysBefore - d });
      sends.push({ key: "today", daysAgo: -d });
      if (-d >= settings.rules.daysAfter) sends.push({ key: "overdue", daysAgo: -d - settings.rules.daysAfter });
    }
    for (const s of sends) {
      if (s.daysAgo > 10) continue;
      const at = addDays(today, -s.daysAgo);
      at.setHours(10, int(0, 20));
      if (at > now) continue;
      const roll = r();
      messages.push({
        id: `msg_${m.id}_${s.key}`,
        memberId: m.id,
        template: s.key,
        lang: m.lang,
        channel: channelFor(),
        at: at.toISOString(),
        status: !m.optIn ? "failed" : roll < 0.45 ? "read" : roll < 0.8 ? "delivered" : roll < 0.95 ? "replied" : "sent",
        costPKR: m.optIn ? 4.2 : 0,
      });
    }
  }
  for (const p of payments.filter((p) => p.source === "inbox" && parseDate(p.at) > addDays(today, -10))) {
    const m = members.find((x) => x.id === p.memberId)!;
    messages.push({ id: `msg_conf_${p.id}`, memberId: m.id, template: "confirmed", lang: m.lang, channel: "shared", at: new Date(new Date(p.at).getTime() + 3 * 60_000).toISOString(), status: "read", costPKR: 0 });
  }
  messages.sort((a, b) => b.at.localeCompare(a.at));

  const audit: AuditEntry[] = [];
  const recentPays = payments.filter((p) => parseDate(p.at) > addDays(today, -3)).sort((a, b) => b.at.localeCompare(a.at));
  for (const p of recentPays.slice(0, 10)) {
    const m = members.find((x) => x.id === p.memberId)!;
    audit.push({
      id: `a_${p.id}`,
      at: p.at,
      actor: p.source === "inbox" ? "Nadia Pervez" : p.recordedBy,
      action: p.source === "inbox" ? "Confirmed screenshot payment" : "Recorded cash payment",
      detail: `${m.name} · PKR ${p.amount.toLocaleString()}`,
    });
  }
  if (rev) {
    const m = members.find((x) => x.id === rev.memberId)!;
    audit.push({ id: "a_rev", at: new Date(new Date(rev.at).getTime() + 30 * 60_000).toISOString(), actor: "Nadia Pervez", action: "Reversed a payment", detail: `${m.name} · PKR ${rev.amount.toLocaleString()} · Entered twice by mistake` });
  }
  audit.push({ id: "a_dev", at: new Date(now.getTime() - 3 * 3_600_000).toISOString(), actor: "GymDost", action: "Paused door access", detail: `${members.filter((m) => !m.deviceEnabled && memberStatus(m, now) === "overdue").length} members past the ${settings.graceDays}-day grace period` });
  audit.sort((a, b) => b.at.localeCompare(a.at));

  const staff = STAFF_SEED.map((s, i) => ({ ...s, lastActive: new Date(now.getTime() - (i * 47 + 12) * 60_000).toISOString() }));

  return { seededOn: todayIso, plans: PLANS, members, payments, inbox, checkins, messages, audit, staff, settings };
}
