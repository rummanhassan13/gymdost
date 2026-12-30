import type { NextConfig } from "next";
import { GOOGLE_MAY, googleTagOn, TAG_PAGES } from "./src/lib/google";
import { isLaunchAddress, SITE_URL } from "./src/lib/site";

/* The receipt reader starts its own worker file and loads its model from disk, which the build can't see by itself. */
const READER = [
  "tesseract.js/src/**/*", "tesseract.js/package.json", "tesseract.js-core/package.json", "@tesseract.js-data/eng/4.0.0_best_int/*",
  // Which one is loaded depends on the processor. The package also ships each one a second time as .wasm.js, for browsers.
  ...["", "-simd", "-relaxedsimd"].flatMap((cpu) => ["", "-lstm"].flatMap((kind) => ["js", "wasm"].map((ext) => `tesseract.js-core/tesseract-core${cpu}${kind}.${ext}`))),
  ...["wasm-feature-detect", "is-url", "regenerator-runtime", "bmp-js", "zlibjs", "node-fetch", "whatwg-url", "tr46", "webidl-conversions"].map((p) => `${p}/**/*`),
].map((p) => `node_modules/${p}`);

const dev = process.env.NODE_ENV === "development";
/*
 * What pages may load and who may show them. Everything comes from our own address, apart from Google's tag on the website's own pages; pictures can also be made
 * on the page itself (QR codes, a receipt before upload). Next puts small scripts in its pages, and the website's pages
 * are made at build time so they can't carry a one-time code, which is why inline scripts are allowed.
 */
const csp = (more: { script: string[]; img: string[]; connect: string[] } = { script: [], img: [], connect: [] }) => [
  "default-src 'self'",
  ["script-src 'self' 'unsafe-inline'", ...(dev ? ["'unsafe-eval'"] : []), ...more.script].join(" "),
  "style-src 'self' 'unsafe-inline'",
  ["img-src 'self' data: blob:", ...more.img].join(" "),
  "font-src 'self' data:",
  ["connect-src 'self'", ...(dev ? ["ws:"] : []), ...more.connect].join(" "),
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const SECURITY = [
  { key: "Content-Security-Policy", value: csp() },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // The next page learns which site somebody came from, never which page: the website's pages report to Google.
  { key: "Referrer-Policy", value: "strict-origin" },
  // The camera is for scanning and for photographing receipts, on our own pages only.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  // BUILD_STANDALONE=1 makes a folder that runs on an ordinary server without installing packages.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  // Which version is running, for /api/health. The deployment sets it to the commit.
  env: { BUILD_VERSION: process.env.BUILD_VERSION || "" },
  // The live build checks only what goes online. The tests are checked on GitHub.
  typescript: { tsconfigPath: process.env.BUILD_STANDALONE === "1" ? "tsconfig.build.json" : "tsconfig.json" },
  serverExternalPackages: ["tesseract.js"],
  outputFileTracingIncludes: { "/api/inbox": READER, "/api/pay/*": READER, "/api/jobs/tick": READER },
  poweredByHeader: false,
  async headers() {
    // Door machines call /iclock/* and /d/KEY/iclock/* with very simple software: their answers stay bare.
    // Receipt pictures (/api/files) set their own, stricter rules.
    const pages = "/((?!iclock/|d/[^/]+/iclock/|api/files/).*)";
    return [
      { source: pages, headers: SECURITY },
      // The website's own pages may also load Google's tag and report to it. The dashboard and members' pages may not.
      ...(googleTagOn() ? TAG_PAGES.map((source) => ({ source, headers: [{ key: "Content-Security-Policy", value: csp(GOOGLE_MAY) }] })) : []),
      // A trial address must not turn up in Google before the launch, or beside the real one afterwards.
      ...(isLaunchAddress(SITE_URL) ? [] : [{ source: pages, headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }]),
      // Only once a visitor really came over https. Not for subdomains: the door gateway has to stay on plain http.
      { source: pages, has: [{ type: "header", key: "x-forwarded-proto", value: "https" }], headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] },
      // These addresses are secrets themselves, so they are never passed on to another site.
      ...["/link/:path*", "/p/:path*"].map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
    ];
  },
  /*
   * Turbopack runs Tailwind in separate programs and talks to them over 127.0.0.1, which Hostinger blocks. Threads need no connection.
   * "force", because plain "workerThreads" quietly goes back to separate programs on newer versions of Node 24.
   */
  experimental: process.env.BUILD_STANDALONE === "1" ? { turbopackPluginRuntimeStrategy: "forceWorkerThreads" } : {},
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
