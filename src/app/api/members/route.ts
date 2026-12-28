import { gymRoute } from "@/server/http";
import { createMember, forTrainer, getMember, listMembers } from "@/server/services/members";
import { newMemberFields } from "./fields";

/** Current members; with ?archived=1 the ones who left too. A trainer gets their own clients, without anything about money or phones. */
export const GET = gymRoute(["owner", "manager", "receptionist", "trainer"], async (c) => {
  if (c.role === "trainer") return (await listMembers(c.tx)).map(forTrainer);
  return listMembers(c.tx, { includeArchived: c.query.get("archived") === "1" });
});

export const POST = gymRoute(["owner", "manager", "receptionist"], async (c) => {
  const b = await c.body(newMemberFields);
  const [g] = await c.tx`select default_lang from gyms where id = ${c.gymId}`;
  const id = await createMember(c, { ...b, phone: b.phone ?? null, optIn: b.optIn ?? false, lang: b.lang ?? g.defaultLang });
  return getMember(c.tx, id);
});
