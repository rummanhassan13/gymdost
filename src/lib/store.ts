"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { addDays, addMonths, isoDate, parseDate, startOfDay, uid } from "./format";
import { makeSeed, type SeedData } from "./seed";
import { memberStatus, shouldHaveAccess } from "./status";
import { PAID_TEMPLATE_PKR, TEMPLATE_BILLING, TEMPLATES } from "./templates";
import type { Lang, Member, PayMethod, Role, Settings, Staff, TemplateKey, WaMode } from "./types";

const safeStorage: StateStorage = {
  getItem: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* storage full or blocked: the demo keeps working in memory */
    }
  },
  removeItem: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export interface Toast {
  id: string;
  title: string;
  body?: string;
  tone?: "ok" | "warn" | "info";
}

interface State extends SeedData {
  role: Role;
  templates: Record<TemplateKey, Record<Lang, string>>;
  overrides: Record<string, string>; // memberId -> ISO until
  toasts: Toast[];

  actorName: () => string;
  setRole: (r: Role) => void;
  toast: (t: Omit<Toast, "id">) => void;
  dismissToast: (id: string) => void;
  resetDemo: () => void;

  confirmInbox: (inboxId: string, memberId: string) => void;
  rejectInbox: (inboxId: string, reason: string) => void;
  recordPayment: (memberId: string, amount: number, method: PayMethod, ref?: string) => void;
  reversePayment: (paymentId: string, reason: string) => void;

  sendReminders: (memberIds: string[], template: TemplateKey, channel: WaMode) => number;
  logClickToSend: (memberId: string, template: TemplateKey) => void;

  freezeMember: (memberId: string, days: number) => void;
  unfreezeMember: (memberId: string) => void;
  extendMember: (memberId: string, days: number, reason: string) => void;
  updateMember: (memberId: string, patch: Partial<Member>) => void;
  addMember: (m: Omit<Member, "id" | "code" | "visits30" | "deviceEnabled">) => string;
  importMembers: (rows: Omit<Member, "id" | "code" | "visits30" | "deviceEnabled">[]) => number;

  simulateCheckin: (memberId: string, method: "fingerprint" | "qr") => "allowed" | "blocked";
  overrideAccess: (memberId: string) => void;
  syncDevice: () => number;

  setSettings: (patch: Partial<Settings>) => void;
  connectOwnNumber: (number: string) => void;
  setTemplate: (key: TemplateKey, lang: Lang, text: string) => void;
  addStaff: (s: Omit<Staff, "id" | "lastActive" | "twoStep">) => void;
  toggleTwoStep: (staffId: string) => void;
}

function fresh() {
  return {
    ...makeSeed(),
    role: "owner" as Role,
    templates: structuredClone(TEMPLATES),
    overrides: {} as Record<string, string>,
    toasts: [] as Toast[],
  };
}

export const useStore = create<State>()(
  persist(
    (set, get) => {
      const audit = (action: string, detail: string) =>
        set((s) => ({ audit: [{ id: uid("a"), at: new Date().toISOString(), actor: get().actorName(), action, detail }, ...s.audit] }));

      const applyRenewal = (memberId: string, amount: number, method: PayMethod, source: "desk" | "inbox", ref?: string) => {
        const s = get();
        const m = s.members.find((x) => x.id === memberId);
        if (!m) return null;
        const plan = s.plans.find((p) => p.id === m.planId)!;
        const cycles = Math.max(1, Math.round(amount / plan.price)) || 1;
        // Lapsed members restart from today; everyone else keeps their own renewal day
        const lapsed = memberStatus(m) === "lapsed";
        const periodFrom = lapsed ? isoDate(new Date()) : m.renewalDate;
        const periodTo = addMonths(periodFrom, plan.months * cycles);
        const payment = {
          id: uid("p"),
          memberId,
          amount,
          method,
          ref,
          at: new Date().toISOString(),
          recordedBy: s.actorName(),
          source,
          status: "confirmed" as const,
          periodFrom,
          periodTo,
        };
        const updated: Member = { ...m, renewalDate: periodTo, deviceEnabled: true };
        set((st) => ({
          payments: [...st.payments, payment],
          members: st.members.map((x) => (x.id === memberId ? updated : x)),
        }));
        return { m: updated, payment };
      };

      return {
        ...fresh(),

        actorName: () => (get().role === "owner" ? get().settings.ownerName : "Usman Ali"),
        setRole: (role) => set({ role }),
        toast: (t) => {
          const id = uid("t");
          set((s) => ({ toasts: [...s.toasts, { ...t, id }] }));
          setTimeout(() => get().dismissToast(id), 4200);
        },
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
        resetDemo: () => {
          set({ ...fresh() });
          get().toast({ title: "Demo data reset", body: "Fresh sample gym loaded.", tone: "info" });
        },

        confirmInbox: (inboxId, memberId) => {
          const it = get().inbox.find((i) => i.id === inboxId);
          if (!it || it.status !== "pending") return;
          const res = applyRenewal(memberId, it.receipt.amount, it.receipt.kind === "Mobile wallet" ? "wallet" : it.receipt.kind === "Raast transfer" ? "raast" : "bank", "inbox", it.receipt.txnId);
          if (!res) return;
          set((s) => ({
            inbox: s.inbox.map((i) => (i.id === inboxId ? { ...i, status: "confirmed", memberId, resolvedBy: s.actorName() } : i)),
            messages: [
              { id: uid("msg"), memberId, template: "confirmed", lang: res.m.lang, channel: s.settings.waMode === "click" ? "click" : s.settings.waMode, at: new Date().toISOString(), status: "delivered", costPKR: 0 },
              ...s.messages,
            ],
          }));
          audit("Confirmed screenshot payment", `${res.m.name} · PKR ${it.receipt.amount.toLocaleString()} · ${it.receipt.txnId}`);
          get().toast({
            title: `${res.m.name} renewed`,
            body: `Membership runs until ${parseDate(res.m.renewalDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}. Door access on, receipt sent on WhatsApp.`,
            tone: "ok",
          });
        },
        rejectInbox: (inboxId, reason) => {
          const it = get().inbox.find((i) => i.id === inboxId);
          if (!it) return;
          set((s) => ({ inbox: s.inbox.map((i) => (i.id === inboxId ? { ...i, status: "rejected", rejectReason: reason, resolvedBy: s.actorName() } : i)) }));
          audit("Rejected screenshot", `${it.fromName} · PKR ${it.receipt.amount.toLocaleString()} · ${reason}`);
          get().toast({ title: "Screenshot rejected", body: "Nothing was recorded. The member keeps their current status.", tone: "info" });
        },
        recordPayment: (memberId, amount, method, ref) => {
          const res = applyRenewal(memberId, amount, method, "desk", ref);
          if (!res) return;
          audit(method === "cash" ? "Recorded cash payment" : "Recorded payment", `${res.m.name} · PKR ${amount.toLocaleString()}`);
          get().toast({ title: "Payment recorded", body: `${res.m.name} is paid until ${parseDate(res.m.renewalDate).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.`, tone: "ok" });
        },
        reversePayment: (paymentId, reason) => {
          const s = get();
          const p = s.payments.find((x) => x.id === paymentId);
          if (!p || p.status === "reversed") return;
          const m = s.members.find((x) => x.id === p.memberId)!;
          const rollBack = m.renewalDate === p.periodTo;
          const updated = rollBack ? { ...m, renewalDate: p.periodFrom } : m;
          updated.deviceEnabled = shouldHaveAccess(updated, s.settings.graceDays);
          set((st) => ({
            payments: st.payments.map((x) => (x.id === paymentId ? { ...x, status: "reversed", reverseReason: reason } : x)),
            members: st.members.map((x) => (x.id === m.id ? updated : x)),
          }));
          audit("Reversed a payment", `${m.name} · PKR ${p.amount.toLocaleString()} · ${reason}`);
          get().toast({ title: "Payment reversed", body: "It stays in the ledger, marked reversed, with your reason.", tone: "info" });
        },

        sendReminders: (memberIds, template, channel) => {
          const s = get();
          const now = new Date().toISOString();
          const logs = memberIds
            .map((id) => s.members.find((m) => m.id === id))
            .filter((m): m is Member => !!m)
            .map((m) => ({
              id: uid("msg"),
              memberId: m.id,
              template,
              lang: m.lang,
              channel,
              at: now,
              status: (m.optIn ? "sent" : "failed") as "sent" | "failed",
              costPKR: m.optIn && TEMPLATE_BILLING[template] === "paid" ? PAID_TEMPLATE_PKR : 0,
            }));
          set((st) => ({ messages: [...logs, ...st.messages] }));
          // Simulate delivery receipts arriving
          setTimeout(() => {
            set((st) => ({ messages: st.messages.map((x) => (logs.some((l) => l.id === x.id) && x.status === "sent" ? { ...x, status: "delivered" } : x)) }));
          }, 1800);
          const failed = logs.filter((l) => l.status === "failed").length;
          audit("Sent WhatsApp reminders", `${logs.length - failed} sent${failed ? `, ${failed} skipped (no opt-in)` : ""}`);
          return logs.length - failed;
        },
        logClickToSend: (memberId, template) => {
          const m = get().members.find((x) => x.id === memberId);
          if (!m) return;
          set((st) => ({ messages: [{ id: uid("msg"), memberId, template, lang: m.lang, channel: "click", at: new Date().toISOString(), status: "opened", costPKR: 0 }, ...st.messages] }));
        },

        freezeMember: (memberId, days) => {
          const m = get().members.find((x) => x.id === memberId)!;
          const until = isoDate(addDays(new Date(), days));
          const renewal = isoDate(addDays(parseDate(m.renewalDate), days));
          set((s) => ({ members: s.members.map((x) => (x.id === memberId ? { ...x, frozenUntil: until, renewalDate: renewal, deviceEnabled: false } : x)) }));
          audit("Froze membership", `${m.name} · ${days} days · renewal moved to ${renewal}`);
          get().toast({ title: `${m.name} frozen for ${days} days`, body: "Renewal date pushed back by the same number of days.", tone: "info" });
        },
        unfreezeMember: (memberId) => {
          const s = get();
          const m = s.members.find((x) => x.id === memberId)!;
          const unused = m.frozenUntil ? Math.max(0, Math.round((startOfDay(parseDate(m.frozenUntil)).getTime() - startOfDay(new Date()).getTime()) / 86_400_000)) : 0;
          const updated: Member = { ...m, frozenUntil: undefined, renewalDate: isoDate(addDays(parseDate(m.renewalDate), -unused)) };
          updated.deviceEnabled = shouldHaveAccess(updated, s.settings.graceDays);
          set((st) => ({ members: st.members.map((x) => (x.id === memberId ? updated : x)) }));
          audit("Ended freeze early", `${m.name} · ${unused} unused days returned`);
        },
        extendMember: (memberId, days, reason) => {
          const s = get();
          const m = s.members.find((x) => x.id === memberId)!;
          const updated: Member = { ...m, renewalDate: isoDate(addDays(parseDate(m.renewalDate), days)) };
          updated.deviceEnabled = shouldHaveAccess(updated, s.settings.graceDays);
          set((st) => ({ members: st.members.map((x) => (x.id === memberId ? updated : x)) }));
          audit("Extended membership", `${m.name} · +${days} days · ${reason}`);
          get().toast({ title: `${m.name} extended by ${days} days`, tone: "ok" });
        },
        updateMember: (memberId, patch) => set((s) => ({ members: s.members.map((x) => (x.id === memberId ? { ...x, ...patch } : x)) })),
        addMember: (m) => {
          const s = get();
          const id = uid("m");
          const code = String(1001 + s.members.length);
          const member: Member = { ...m, id, code, visits30: 0, deviceEnabled: true };
          member.deviceEnabled = shouldHaveAccess(member, s.settings.graceDays);
          set((st) => ({ members: [...st.members, member] }));
          audit("Added member", `${m.name} · device ID ${code}`);
          return id;
        },
        importMembers: (rows) => {
          const s = get();
          const start = s.members.length;
          const added: Member[] = rows.map((m, i) => {
            const mem: Member = { ...m, id: uid("m"), code: String(1001 + start + i), visits30: 0, deviceEnabled: true };
            mem.deviceEnabled = shouldHaveAccess(mem, s.settings.graceDays);
            return mem;
          });
          set((st) => ({ members: [...st.members, ...added] }));
          audit("Imported members", `${added.length} members from spreadsheet`);
          return added.length;
        },

        simulateCheckin: (memberId, method) => {
          const s = get();
          const m = s.members.find((x) => x.id === memberId)!;
          const override = s.overrides[memberId] && new Date(s.overrides[memberId]) > new Date();
          const allowed = override || shouldHaveAccess(m, s.settings.graceDays);
          const st = memberStatus(m);
          const reason = allowed
            ? undefined
            : st === "frozen"
              ? "Membership frozen"
              : st === "lapsed"
                ? "Membership lapsed"
                : "Fee overdue beyond grace period";
          const c = { id: uid("c"), memberId, at: new Date().toISOString(), method, result: (allowed ? "allowed" : "blocked") as "allowed" | "blocked", reason };
          set((x) => ({
            checkins: [...x.checkins, c],
            members: allowed ? x.members.map((mm) => (mm.id === memberId ? { ...mm, lastVisit: c.at, visits30: mm.visits30 + 1 } : mm)) : x.members,
          }));
          return c.result;
        },
        overrideAccess: (memberId) => {
          const m = get().members.find((x) => x.id === memberId)!;
          set((s) => ({ overrides: { ...s.overrides, [memberId]: new Date(Date.now() + 86_400_000).toISOString() } }));
          audit("Opened door for 24 hours", `${m.name} · manual override`);
          get().toast({ title: `${m.name} can enter for 24 hours`, body: "Logged in the audit trail with your name.", tone: "warn" });
        },
        syncDevice: () => {
          const s = get();
          let changed = 0;
          const members = s.members.map((m) => {
            const should = shouldHaveAccess(m, s.settings.graceDays);
            if (should !== m.deviceEnabled) changed++;
            return { ...m, deviceEnabled: should };
          });
          set((st) => ({ members, settings: { ...st.settings, device: { ...st.settings.device, lastSeen: new Date().toISOString(), status: "online" } } }));
          return changed;
        },

        setSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
        connectOwnNumber: (number) => {
          set((s) => ({ settings: { ...s.settings, ownNumber: number, ownNumberStatus: "connected", waMode: "own" } }));
          audit("Connected own WhatsApp number", number);
        },
        setTemplate: (key, lang, text) => set((s) => ({ templates: { ...s.templates, [key]: { ...s.templates[key], [lang]: text } } })),
        addStaff: (st) => {
          set((s) => ({ staff: [...s.staff, { ...st, id: uid("s"), lastActive: "", twoStep: false }] }));
          audit("Invited staff", `${st.name} · ${st.role}`);
        },
        toggleTwoStep: (staffId) => set((s) => ({ staff: s.staff.map((x) => (x.id === staffId ? { ...x, twoStep: !x.twoStep } : x)) })),
      };
    },
    {
      name: "gymdost-demo-v1",
      // Rehydrated after mount (see AppShell) so the server HTML and the first client render match
      skipHydration: true,
      storage: createJSONStorage(() => safeStorage),
      partialize: (s) => {
        const { toasts: _t, ...rest } = s;
        void _t;
        return rest;
      },
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined;
        // Sample data is anchored to the day it was made; start fresh on a new day so dates stay realistic.
        if (!p || p.seededOn !== isoDate(new Date())) return current;
        return { ...current, ...p, toasts: [] };
      },
    },
  ),
);

/** Derived numbers used across the dashboard. */
export function monthNumbers(s: Pick<State, "members" | "payments" | "plans">, now = new Date()) {
  const y = now.getFullYear();
  const mo = now.getMonth();
  const inMonth = (iso: string) => {
    const d = parseDate(iso);
    return d.getFullYear() === y && d.getMonth() === mo;
  };
  const price = (m: Member) => s.plans.find((p) => p.id === m.planId)!.price;
  const collected = s.payments.filter((p) => p.status === "confirmed" && inMonth(p.at)).reduce((a, p) => a + p.amount, 0);
  const paidIds = new Set(s.payments.filter((p) => p.status === "confirmed" && inMonth(p.periodFrom)).map((p) => p.memberId));
  let outstanding = 0;
  let outstandingCount = 0;
  for (const m of s.members) {
    const st = memberStatus(m, now);
    if (st === "lapsed" || st === "frozen") continue;
    if (inMonth(m.renewalDate) && !paidIds.has(m.id)) {
      outstanding += price(m);
      outstandingCount++;
    }
  }
  return { collected, outstanding, outstandingCount, expected: collected + outstanding };
}
