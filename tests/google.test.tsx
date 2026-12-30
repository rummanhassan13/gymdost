import type { NextConfig } from "next";
import { readdirSync, readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { countDemoRequest, TAG_PAGES } from "../src/lib/google";
import { PAGES } from "../src/lib/seo";
import { BASE } from "./helpers/client";

const LIVE = "https://nafaro.app";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });
/** The site as it is built for this address */
const built = async (address: string) => {
  vi.stubEnv("APP_URL", address); vi.resetModules();
  const { GoogleTag } = await import("../src/components/GoogleTag");
  const config = ((await import("../next.config")) as unknown as { default: NextConfig }).default, rules = await config.headers!();
  const find = (path: string, key: string) => rules.filter((r) => r.source === path || (path !== "/iclock/x" && r.source.startsWith("/((?!") && !r.has)).flatMap((r) => r.headers).filter((h) => h.key === key).at(-1)?.value ?? "";
  return { html: renderToStaticMarkup(<GoogleTag />), csp: (path: string) => find(path, "Content-Security-Policy") };
};

describe("Google's tag", () => {
  it("is Google's own code, once, on nafaro.app", async () => {
    const { html } = await built(LIVE);
    expect(html.match(/gtm\.js\?id=GTM-NGTKF4JQ/g)).toHaveLength(1);
    expect(html).toContain("window.dataLayer = window.dataLayer || [];"); expect(html).toContain("gtag('js', new Date());");
  });
  it("is not on a trial address, and Google isn't let in there", async () => {
    for (const address of ["", "http://127.0.0.1:4300", "https://something.hostingersite.com", "https://nafaro.app.example.com"]) {
      const { html, csp } = await built(address);
      expect(html, address).toBe(""); expect(csp("/"), address).not.toMatch(/google/);
    }
  });
  it("may load on the website's pages and nowhere else", async () => {
    const { csp } = await built(LIVE);
    expect(TAG_PAGES).toEqual([...Object.values(PAGES).map((p) => p.path), "/get-app"]);
    for (const p of TAG_PAGES) { expect(csp(p), p).toMatch(/script-src 'self' 'unsafe-inline' https:\/\/www\.googletagmanager\.com;/); expect(csp(p), p).toContain("frame-ancestors 'none'"); }
    for (const p of ["/app", "/app/members", "/login", "/signup", "/link/x", "/p/x", "/c/x", "/admin"]) { expect(csp(p), p).toContain("script-src 'self'"); expect(csp(p), p).not.toMatch(/google/); }
  });
  it("isn't in the pages of this test site", async () => {
    for (const p of [...TAG_PAGES, "/login"]) expect(await (await fetch(BASE() + p)).text(), p).not.toContain("googletagmanager.com/gtm.js");
  });
  it("hears that a demo was asked for, and nothing about who asked", () => {
    const gtag = vi.fn();
    vi.stubGlobal("window", { gtag }); countDemoRequest();
    expect(gtag.mock.calls).toEqual([["event", "generate_lead"]]);
    vi.stubGlobal("window", {}); expect(() => countDemoRequest()).not.toThrow();
  });
  it("can't be carried into the rest of Nafaro by a link that doesn't load the page again", () => {
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : f.name.endsWith(".tsx") ? [`${dir}/${f.name}`] : []));
    const website = (f: string) => /^src\/(app\/(page|pricing\/|security\/|privacy\/|terms\/|get-app\/)|components\/(landing\/|marketing|ContactForm|Calculators))/.test(f);
    let looked = 0;
    for (const f of files("src")) for (const [tag, href] of readFileSync(f, "utf8").matchAll(/<Link\b[^>]*?\bhref=\{?["'`]([^"'`]*)["'`][^>]*>/g)) {
      const page = href.split(/[?#]/)[0] || "/", toWebsite = TAG_PAGES.includes(page); looked++;
      if (!/target="_blank"/.test(tag)) expect(website(f), `${f}: ${tag} has to be a plain <a>`).toBe(toWebsite);
    }
    expect(looked).toBeGreaterThan(20);
  });
});
