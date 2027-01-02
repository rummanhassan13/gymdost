import postgres from "postgres";
import { PRICING } from "../../src/lib/pricing";
import type { Role } from "../../src/lib/types";

export const BASE = () => process.env.APP_URL!;
let n = Date.now() % 1_000_000;
/** A mobile number nobody else in this run has. */
export const newPhone = () => `03${String(100_000_000 + ((n += 7) * 31) % 900_000_000)}`;

export interface Res<T = any> { status: number; data: T; error?: { code: string; message: string; data?: any }; headers: Headers }

/** One person with their own cookies, talking to the app over HTTP like a browser does. */
export class Client {
  cookies = new Map<string, string>();
  constructor(public name = "visitor") {}
  async raw(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const form = body instanceof FormData;
    const r = await fetch(BASE() + path, {
      method, redirect: "manual",
      headers: { origin: BASE(), cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...(body !== undefined && !form ? { "content-type": "application/json" } : {}), ...headers },
      body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
    });
    for (const c of r.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split("=");
      if (!v || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(k); else this.cookies.set(k, v);
    }
    return r;
  }
  async call<T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Res<T>> {
    const r = await this.raw(method, path, body, headers);
    const j = await r.json().catch(() => null);
    return { status: r.status, data: j, error: j?.error, headers: r.headers };
  }
  get = <T = any>(p: string) => this.call<T>("GET", p);
  post = <T = any>(p: string, b: unknown = {}) => this.call<T>("POST", p, b);
  patch = <T = any>(p: string, b: unknown = {}) => this.call<T>("PATCH", p, b);
  /** Like post/get, but the test fails when the call does. */
  async ok<T = any>(method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
    const r = await this.call<T>(method, path, body);
    if (r.status >= 400) throw new Error(`${this.name}: ${method} ${path} → ${r.status} ${JSON.stringify(r.error)}`);
    return r.data;
  }
}

export const PASSWORD = "strong horse 42";
export interface TestGym { owner: Client; gymId: string; slug: string; planId: string; phone: string; staff: (role: Role, name?: string) => Promise<Client> }

/** What "Activate" in the admin area does, straight in the database: the gym opens at the moment it was created (on the app's own clock). */
export async function activate(gymId: string) {
  await sql()`update gymdost.gyms set approval = 'open', approved_at = created_at where id = ${gymId}`;
  await sql()`insert into gymdost.subscriptions (gym_id, trial_ends_at) select id, created_at + make_interval(days => ${PRICING.trialDays}) from gymdost.gyms where id = ${gymId}`;
}

/** Signs up a new gym through the real sign-up and opens it. `staff("receptionist")` invites and joins a colleague. */
export async function newGym(name = "Test Gym"): Promise<TestGym> {
  const owner = new Client("owner");
  const phone = newPhone();
  await sql()`delete from gymdost.rate_limits`; // sign-up is limited per address; tests all come from one
  const g = await owner.ok("POST", "/api/auth/signup", { name: `Owner of ${name}`, gymName: name, area: "Johar Town", city: "Lahore", phone, email: "", password: PASSWORD, acceptTerms: true });
  await activate(g.id);
  const [plan] = await sql()`select id from gymdost.plans where gym_id = ${g.id}`;
  return {
    owner, gymId: g.id, slug: g.slug, planId: plan.id, phone,
    staff: async (role, who = `The ${role}`) => {
      const inv = await owner.ok("POST", "/api/staff", { name: who, phone: newPhone(), role });
      const c = new Client(role);
      await c.ok("POST", "/api/auth/link", { token: inv.url.split("/link/")[1], password: PASSWORD });
      return c;
    },
  };
}

let _sql: ReturnType<typeof postgres> | undefined;
/** Direct access as the database owner, to set up or check things the app doesn't show. */
export const sql = () => (_sql ??= postgres(process.env.DATABASE_URL!, { max: 2, onnotice: () => {}, idle_timeout: 5, connection: { search_path: "gymdost, pg_temp" } }));

/** Moves the app's clock. Pass null to go back to real time. */
export async function setClock(at: string | null) {
  const r = await fetch(`${BASE()}/api/test/clock`, { method: "POST", headers: { "content-type": "application/json", "x-gateway-secret": process.env.GATEWAY_SECRET! }, body: JSON.stringify({ at }) });
  if (!r.ok) throw new Error(`clock: ${r.status}`);
}
