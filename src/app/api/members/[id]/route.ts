import { gymRoute } from "@/server/http";
import { listApprovals } from "@/server/services/approvals";
import { forTrainer, getMember, updateMember } from "@/server/services/members";
import { memberFields } from "../fields";

export const GET = gymRoute(["owner", "manager", "receptionist", "trainer"], async (c) => {
  const id = c.params.id;
  const member = await getMember(c.tx, id);
  const checkins = await c.tx`select id, at, method, result, reason from checkins where member_id = ${id} order by at desc limit 20`;
  if (c.role === "trainer") {
    if (member.status === "archived") return { member: forTrainer(member), payments: [], messages: [], checkins: [], events: [], requests: [] };
    return { member: forTrainer(member), payments: [], messages: [], checkins: checkins.map((x) => ({ ...x, reason: null })), events: [], requests: [] };
  }
  const payments = await c.tx`
    select id, receipt_no, member_id, ${member.name} as member_name, plan_name, price, amount, discount, method, ref, paid_at, recorded_name, source, cycles, period_from, period_to, credit_after,
      status, reverse_reason, reversed_name, reversed_at
    from payments where member_id = ${id} order by paid_at desc, receipt_no desc limit 200`;
  const messages = await c.tx`
    select id, member_id, ${member.name} as member_name, template, lang, phone, body, status, error, automatic, created_by, created_at, sent_at
    from messages where member_id = ${id} and direction = 'out' order by created_at desc limit 20`;
  const events = await c.tx`select id, kind, days, detail, actor, at from membership_events where member_id = ${id} order by at desc limit 50`;
  return { member, payments, messages, checkins, events, requests: await listApprovals(c.tx, { memberId: id, openOnly: true }) };
});

export const PATCH = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  await updateMember(c, c.params.id, await c.body(memberFields.partial().strict()));
  return getMember(c.tx, c.params.id);
});
