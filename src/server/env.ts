import "server-only";

/** Reads settings from the environment. Nothing secret has a default outside development. */
const prod = process.env.NODE_ENV === "production";

function need(name: string, devDefault?: string) {
  const v = process.env[name];
  if (v) return v;
  if (devDefault !== undefined && (!prod || process.env.ALLOW_DEV_DEFAULTS === "1")) return devDefault;
  throw new Error(`Missing environment variable ${name} (see .env.example)`);
}

export const env = {
  get databaseUrl() { return need("DATABASE_URL"); },
  get dbPool() { return Number(process.env.DB_POOL || 5); },
  /** 32+ random bytes, base64. Signs links and encrypts stored keys. Losing it means re-entering those keys. */
  get appSecret() { return need("APP_SECRET", "dev-only-secret-dev-only-secret-dev-only"); },
  /** Public address, no trailing slash. */
  get appUrl() { return need("APP_URL", "http://localhost:3000").replace(/\/$/, ""); },
  /** Shared with the Cloudflare gateway that forwards door devices and runs the clock. */
  get gatewaySecret() { return need("GATEWAY_SECRET", "dev-gateway-secret"); },
  get testClock() { return process.env.ALLOW_TEST_CLOCK === "1"; },
  get secureCookies() { return this.appUrl.startsWith("https://"); },
};
