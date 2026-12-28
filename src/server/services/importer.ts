import "server-only";
import { addDays, dayOf } from "@/lib/dates";
import { fmtLongDate, pkr } from "@/lib/format";
import {
  cleanName, cleanPhone, dateOrder, guessMonths, MAX_ROWS, nextOwnDay, planKey, readDate, readGender, readMoney, settleDate, UNDO_WORDS,
  type DateOrder, type ImportPreview, type ImportRow, type LastImport, type PlanChoice, type PlanMatch, type SheetRow, type UndoAnswer,
} from "@/lib/import";
import { audit } from "../audit";
import { AppError } from "../errors";
import type { Actor } from "./members";

export interface ImportInput {
  fileName: string; rows: SheetRow[]; dateOrder?: DateOrder; plans?: Record<string, PlanChoice>;
  /** Rows the person chose not to bring in. */
  leaveOut?: number[];
  /** The gym confirmed these members agreed to WhatsApp messages. */
  optIn: boolean;
}
interface Ready extends ImportRow { gender: "M" | "F" | null; code: number | null; key: string; customPrice: number | null; planId: string | null; memo: string; anchor: number }

const sameName = (v: string) => v.toLowerCase().replace(/[\s.]+/g, " ").trim();
const cut = (s: string, n = 40) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Reads and checks every row against the gym as it is now. Changes nothing. */
async function check(c: Actor, i: ImportInput): Promise<{ preview: ImportPreview; ready: Ready[] }> {
  if (!i.rows.length) throw new AppError("empty", "There are no members in this file.");
  if (i.rows.length > MAX_ROWS) throw new AppError("too_many", `A file can have up to ${MAX_ROWS.toLocaleString("en-PK")} members. This one has ${i.rows.length.toLocaleString("en-PK")}. Split it into smaller files.`);
  if (new Set(i.rows.map((r) => r.row)).size !== i.rows.length) throw new AppError("bad_rows", "Two rows have the same number. Load the file again.");

  const plans = await c.tx`select id, name, price, months from plans where gym_id = ${c.gymId} and active order by sort, created_at` as unknown as { id: string; name: string; price: number; months: number }[];
  const members = await c.tx`select m.name, m.phone, m.code, m.archived_at, m.archived_at is not null and i.undone_at is not null as undone from members m left join imports i on i.id = m.import_id
    where m.gym_id = ${c.gymId}` as unknown as { name: string; phone: string | null; code: number; archivedAt: string | null; undone: boolean }[];

  /* dates: one order for the whole sheet */
  const read = i.rows.map((r) => ({ due: readDate(r.due), joined: readDate(r.joined) }));
  const found = dateOrder(read.flatMap((r) => [r.due, r.joined]));
  const order = i.dateOrder ?? found.order;
  const eg = found.unsure;
  const show = (o: DateOrder) => { const d = settleDate(eg, o); return d && "iso" in d ? fmtLongDate(d.iso) : ""; };
  const dates: ImportPreview["dates"] = { order, used: found.used, ask: eg && !i.dateOrder ? { example: `${eg.a}/${eg.b}/${eg.year}`, dmy: show("dmy"), mdy: show("mdy") } : null };

  /* plans: what the sheet calls them, and which of the gym's plans that is */
  const fees = i.rows.map((r) => readMoney(r.fee));
  const groups = new Map<string, { text: string; rows: number[] }>();
  i.rows.forEach((r, n) => { const k = planKey(r.plan); if (!groups.has(k)) groups.set(k, { text: k ? cleanName(r.plan) : "", rows: [] }); groups.get(k)!.rows.push(n); });
  const matches = new Map<string, PlanMatch>();
  const newNames = new Set<string>();
  for (const [key, g] of groups) {
    let choice: PlanChoice | undefined = i.plans?.[key];
    if (!choice) {
      const same = plans.find((p) => planKey(p.name) === key);
      if (same) choice = { planId: same.id };
      else if (!key && plans.length) choice = { planId: plans[0].id };
      else {
        // A new plan at the fee most of its members pay
        const n = new Map<number, number>();
        for (const x of g.rows) if (fees[x] != null && fees[x]! > 0) n.set(fees[x]!, (n.get(fees[x]!) ?? 0) + 1);
        const top = [...n].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
        choice = { name: (g.text || "Monthly").slice(0, 80), price: top?.[0] ?? null, months: guessMonths(g.text) };
      }
    }
    let error: string | null = null;
    if ("planId" in choice) { const id = choice.planId; if (!plans.some((p) => p.id === id)) error = "Choose one of your plans."; }
    else {
      const k = planKey(choice.name);
      if (!k) error = "Give the plan a name.";
      else if (choice.price === null) error = "Enter a price for this plan.";
      else if (plans.some((p) => planKey(p.name) === k)) error = "You already have a plan with this name. Choose it from the list.";
      else if (newNames.has(k)) error = "Two new plans have the same name.";
      newNames.add(k);
    }
    matches.set(key, { key, text: g.text, members: g.rows.length, choice, isNew: !("planId" in choice), error });
  }

  /* rows */
  const out = new Set(i.leaveOut ?? []);
  const byPhone = new Map<string, { name: string; code: number; archivedAt: string | null }[]>();
  for (const m of members) if (m.phone && !m.undone) byPhone.set(m.phone, [...(byPhone.get(m.phone) ?? []), m]);
  const codes = new Map(members.map((m) => [m.code, m]));
  const names = new Set(members.filter((m) => !m.archivedAt).map((m) => sameName(m.name)));
  const filePhones = new Map<string, { name: string; row: number }[]>(), fileCodes = new Map<number, number>(), fileNames = new Map<string, number>();

  const ready: Ready[] = i.rows.map((r, n) => {
    const errors: string[] = [], notes: string[] = [];
    const leftOut = out.has(r.row);
    const name = cleanName(r.name);
    if (!name) errors.push("Name missing");
    else if (name.length > 120) errors.push("Name is too long");

    const ph = cleanPhone(r.phone);
    if (ph.error) errors.push(ph.error);
    else if (ph.note) notes.push(ph.note);
    else if (!ph.phone) notes.push("No phone, so no messages");

    const m = matches.get(planKey(r.plan))!;
    let plan: { name: string; price: number | null; months: number };
    let planId: string | null = null;
    const fee = fees[n];
    if ("planId" in m.choice) {
      // No plan in the sheet, but the fee is one of the gym's own prices
      const byFee = !m.key && fee != null && !i.plans?.[""] ? plans.find((p) => p.price === fee) : undefined;
      const p = byFee ?? plans.find((x) => x.id === (m.choice as { planId: string }).planId) ?? { id: "", name: "", price: null, months: 1 };
      plan = p; planId = p.id || null;
    } else plan = { ...m.choice, name: m.choice.name.trim() };
    if (m.error) errors.push(`Plan "${cut(m.text || plan.name)}": ${m.error}`);

    let customPrice: number | null = null;
    if (fee === undefined || (fee !== null && (fee < 0 || fee > 10_000_000))) errors.push(`Can't read the fee "${cut(String(r.fee))}"`);
    else if (fee !== null && plan.price !== null && fee !== plan.price) { customPrice = fee; notes.push(fee === 0 ? "Free member" : `Own fee ${pkr(fee)}`); }

    const joined = settleDate(read[n].joined, order), due = settleDate(read[n].due, order);
    let joinDate = c.today, dueDate = c.today, anchor = dayOf(c.today);
    if (joined && "error" in joined) errors.push(`Joining date "${cut(String(r.joined), 20)}": ${joined.error}`);
    else if (joined) { joinDate = joined.iso; if (joinDate > addDays(c.today, 60)) errors.push("Joining date is in the future"); }
    if (due && "error" in due) errors.push(`Due date "${cut(String(r.due), 20)}": ${due.error}`);
    else if (due) {
      dueDate = due.iso; anchor = dayOf(dueDate);
      if (dueDate > addDays(c.today, 366 * 5)) errors.push("Due date is more than 5 years away");
      else if (dueDate < addDays(c.today, -366 * 10)) errors.push("Due date is more than 10 years ago");
      else if (dueDate < addDays(c.today, -30)) notes.push("Over 30 days late: comes in as lapsed");
      if (!joined) joinDate = dueDate < c.today ? dueDate : c.today;
    } else if (joined && "iso" in joined && !errors.length) {
      dueDate = nextOwnDay(joined.iso, plan.months, c.today); anchor = dayOf(joined.iso);
      notes.push("No due date: taken from the joining day");
    } else if (!joined) notes.push("No dates: first fee due today");

    const owes = readMoney(r.owes);
    if (owes === undefined || Math.abs(owes ?? 0) > 10_000_000) errors.push(`Can't read the balance "${cut(String(r.owes))}"`);
    else if (owes) {
      notes.push(owes > 0 ? `Owes ${pkr(owes)} on top of the fee` : `${pkr(-owes)} paid ahead`);
      if (owes > 0 && dueDate <= c.today && owes === (customPrice ?? plan.price)) notes.push("Balance is the same as the fee: check it isn't counted twice");
    }
    const gender = readGender(r.gender);
    if (gender === undefined) notes.push(`Gender "${cut(String(r.gender), 15)}" not used`);

    let code: number | null = null;
    const codeText = cleanName(r.code);
    if (codeText) {
      code = /^\d{1,9}$/.test(codeText) && Number(codeText) > 0 ? Number(codeText) : null;
      if (code === null) errors.push(`Door number "${cut(codeText, 15)}" isn't a number`);
      else if (codes.has(code)) errors.push(`Door number ${code} belongs to ${codes.get(code)!.name}`);
      else if (!leftOut && fileCodes.has(code)) errors.push(`Door number ${code} is also on row ${fileCodes.get(code)}`);
      else if (!leftOut) fileCodes.set(code, r.row);
    }

    // The same person twice is an error. A family sharing one phone is not.
    if (ph.phone && name) {
      const here = byPhone.get(ph.phone) ?? [], me = sameName(name);
      const same = here.find((x) => sameName(x.name) === me && !x.archivedAt), before = here.find((x) => sameName(x.name) === me && x.archivedAt);
      const twin = filePhones.get(ph.phone)?.find((x) => sameName(x.name) === me);
      if (same) errors.push(`Already a member, number ${same.code}`);
      else if (before) errors.push(`Was a member before, number ${before.code}. Bring them back from the member list instead`);
      else if (twin && !leftOut) errors.push(`Same name and phone as row ${twin.row}`);
      else {
        const other = here.find((x) => !x.archivedAt)?.name ?? filePhones.get(ph.phone)?.[0]?.name;
        if (other) notes.push(`Shares a phone with ${other}`);
      }
      if (!leftOut) filePhones.set(ph.phone, [...(filePhones.get(ph.phone) ?? []), { name, row: r.row }]);
    } else if (name && !ph.error) {
      const me = sameName(name);
      if (names.has(me)) notes.push("Someone with this name is already a member");
      else if (fileNames.has(me)) notes.push(`Same name as row ${fileNames.get(me)}`);
      if (!leftOut) fileNames.set(me, r.row);
    }
    return {
      row: r.row, name, phone: ph.phone, rawPhone: r.phone ?? "", planName: plan.name, fee: customPrice ?? plan.price, due: dueDate, joined: joinDate, owes: owes ?? 0, errors, notes, leftOut,
      gender: gender ?? null, code, key: m.key, customPrice, planId, memo: cleanName(r.notes).slice(0, 500), anchor,
    };
  });
  const open = ready.filter((r) => !r.leftOut), bad = open.filter((r) => r.errors.length).length;
  return {
    ready,
    preview: {
      rows: ready.map(({ gender: _g, code: _c, key: _k, customPrice: _p, planId: _i, memo: _m, anchor: _a, ...r }) => r), plans: [...matches.values()].sort((a, b) => b.members - a.members), dates,
      ready: open.length - bad, bad, leftOut: ready.length - open.length, saved: null,
    },
  };
}

/** What would happen, row by row. */
export const previewImport = async (c: Actor, i: ImportInput) => (await check(c, i)).preview;

/** Saves the whole file or nothing. The caller's transaction ends without a trace if anything here throws. */
export async function saveImport(c: Actor, i: ImportInput): Promise<ImportPreview> {
  // One import at a time per gym, so two people loading the same file can't both pass the duplicate check.
  await c.tx`select pg_advisory_xact_lock(hashtext(${"import:" + c.gymId}))`;
  const { preview, ready } = await check(c, i);
  if (preview.dates.ask) throw new AppError("date_order", `Say how dates are written first: is ${preview.dates.ask.example} ${preview.dates.ask.dmy} or ${preview.dates.ask.mdy}?`, 422, preview);
  if (preview.bad) {
    const first = preview.rows.find((r) => r.errors.length && !r.leftOut)!;
    throw new AppError("bad_rows", `Nothing was saved. ${preview.bad} ${preview.bad === 1 ? "row has" : "rows have"} a problem, starting with row ${first.row}: ${first.errors[0]}.`, 422, preview);
  }
  const rows = ready.filter((r) => !r.leftOut);
  if (!rows.length) throw new AppError("empty", "Every row is left out, so there's nothing to import.");

  const planIds = new Map<string, string>();
  const used = new Set(rows.map((r) => r.key));
  const [{ sort }] = await c.tx`select coalesce(max(sort), 0) + 1 as sort from plans where gym_id = ${c.gymId}`;
  let k = 0;
  for (const m of preview.plans) {
    if ("planId" in m.choice || !used.has(m.key)) continue;
    const [p] = await c.tx`insert into plans (gym_id, name, price, months, sort) values (${c.gymId}, ${m.choice.name.trim()}, ${m.choice.price}, ${m.choice.months}, ${sort + k++}) returning id`;
    planIds.set(m.key, p.id);
  }
  const [{ lang }] = await c.tx`select default_lang as lang from gyms where id = ${c.gymId}`;
  const [{ now }] = await c.tx`select app_now() as now`;
  const [imp] = await c.tx`insert into imports (gym_id, file_name, members, plan_ids, own_codes, created_by, created_name, created_at)
    values (${c.gymId}, ${i.fileName.slice(0, 200)}, ${rows.length}, ${[...planIds.values()]}::uuid[], ${rows.some((r) => r.code !== null)}, ${c.userId}, ${c.actor}, ${now}) returning id`;

  // Members already on the door machine keep their numbers; everyone else gets the next free ones above them.
  const top = Math.max(0, ...rows.map((r) => r.code ?? 0));
  if (top) await c.tx`select reserve_number(${c.gymId}, 'member', ${top})`;
  const need = rows.filter((r) => r.code === null).length;
  let next = need ? (await c.tx`select next_number(${c.gymId}, 'member', ${need}) as last`)[0].last - need + 1 : 0;

  for (let at = 0; at < rows.length; at += 1000) {
    const added = await c.tx`insert into members ${c.tx(rows.slice(at, at + 1000).map((r) => ({
      gymId: c.gymId, code: r.code ?? next++, name: r.name, phone: r.phone, gender: r.gender, planId: r.planId ?? planIds.get(r.key)!, customPrice: r.customPrice,
      joinDate: r.joined, dueDate: r.due, anchorDay: r.anchor, credit: r.owes ? -r.owes : 0, optIn: i.optIn && !!r.phone, optInAt: i.optIn && r.phone ? now : null, lang, notes: r.memo, importId: imp.id, createdAt: now,
    })))} returning id`.catch((e) => {
      if (e.code === "23505") throw new AppError("busy", "Someone added a member at the same moment, so nothing was saved. Press import again.", 409);
      throw e;
    });
    await c.tx`insert into membership_events ${c.tx(added.map((m) => ({ gymId: c.gymId, memberId: m.id, kind: "import", detail: "From a spreadsheet", actor: c.actor, at: now })))}`;
  }
  await audit(c, "Imported members", `${rows.length.toLocaleString("en-PK")} members from ${i.fileName.slice(0, 80) || "a spreadsheet"}${planIds.size ? ` · ${planIds.size} new ${planIds.size === 1 ? "plan" : "plans"}` : ""}${preview.leftOut ? ` · ${preview.leftOut} rows left out` : ""}${i.optIn ? " · confirmed they agreed to WhatsApp messages" : ""}`, "import", imp.id);
  return { ...preview, saved: { importId: imp.id, members: rows.length } };
}

/** The newest import and whether it can still be taken back. */
export async function lastImport(c: Actor): Promise<LastImport | null> {
  const [i] = await c.tx`select id, file_name, members, created_at, created_name, undone_at from imports where gym_id = ${c.gymId} order by undone_at is not null, created_at desc limit 1`;
  if (!i) return null;
  const [{ undo }] = await c.tx`select undo_import(${i.id}, true, '') as undo`;
  return { ...(i as any), undo };
}
export async function undoImport(c: Actor, id: string) {
  const [i] = await c.tx`select file_name, members from imports where id = ${id} and gym_id = ${c.gymId}`;
  const [{ answer }] = await c.tx`select undo_import(${id}, false, ${c.actor}) as answer` as unknown as [{ answer: UndoAnswer }];
  if (answer !== "ok" && answer !== "archived") throw new AppError(answer, UNDO_WORDS[answer], answer === "not_found" ? 404 : 409);
  await audit(c, "Undid an import", `${i.members.toLocaleString("en-PK")} members from ${i.fileName || "a spreadsheet"} ${answer === "ok" ? "taken out" : "marked as left"}`, "import", id);
  return { members: i.members as number, kept: answer === "archived" };
}
