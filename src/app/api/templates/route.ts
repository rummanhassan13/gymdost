import { z } from "zod";
import type { Wording } from "@/lib/messages";
import { checkWording, LANG_LABEL, sampleFacts, TEMPLATE_LABEL, TEMPLATES } from "@/lib/templates";
import type { Lang, TemplateKey } from "@/lib/types";
import { audit } from "@/server/audit";
import { now } from "@/server/clock";
import { env } from "@/server/env";
import { AppError } from "@/server/errors";
import { gymRoute } from "@/server/http";

const KEYS = Object.keys(TEMPLATES) as [TemplateKey, ...TemplateKey[]], LANGS = Object.keys(LANG_LABEL) as [Lang, ...Lang[]];

export const GET = gymRoute(["owner", "manager", "receptionist"], async (c): Promise<Wording[]> => {
  const own = await c.tx`select key, lang, body from templates where gym_id = ${c.gymId}`;
  return KEYS.flatMap((key) => LANGS.map((lang) => {
    const mine = own.find((t) => t.key === key && t.lang === lang);
    return { key, lang, body: mine?.body ?? TEMPLATES[key][lang], custom: !!mine };
  }));
});

/** Changes one message in one language. `body: null` goes back to the standard wording. */
export const PATCH = gymRoute(["owner"], async (c) => {
  const b = await c.body(z.object({ key: z.enum(KEYS), lang: z.enum(LANGS), body: z.string().max(2000).nullable() }));
  const what = `${TEMPLATE_LABEL[b.key]} · ${LANG_LABEL[b.lang]}`;
  // Line breaks stay; other control characters can't be stored or shown.
  const body = b.body?.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f]/g, " ").trim() ?? null;
  if (body === null || body === TEMPLATES[b.key][b.lang]) {
    const r = await c.tx`delete from templates where gym_id = ${c.gymId} and key = ${b.key} and lang = ${b.lang}`;
    if (r.count) await audit(c, "Went back to the standard message wording", what, "template", `${b.key}.${b.lang}`);
    return;
  }
  const [g] = await c.tx`select name, raast_id, account_title, grace_days from gyms where id = ${c.gymId}`;
  const { problem } = checkWording(b.key, b.lang, body, sampleFacts(g as unknown as Parameters<typeof sampleFacts>[0], env.appUrl, c.today));
  if (problem) throw new AppError("bad_wording", problem, 422);
  await c.tx`insert into templates (gym_id, key, lang, body, updated_at) values (${c.gymId}, ${b.key}, ${b.lang}, ${body}, ${now()})
    on conflict (gym_id, key, lang) do update set body = excluded.body, updated_at = excluded.updated_at`;
  await audit(c, "Changed message wording", what, "template", `${b.key}.${b.lang}`);
});
