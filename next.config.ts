import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
/*
 * What pages may load and who may show them. Everything comes from our own address; pictures can also be made
 * on the page itself (QR codes, a receipt before upload). Next puts small scripts in its pages, and the website's pages
 * are made at build time so they can't carry a one-time code, which is why inline scripts are allowed.
 */
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");
const SECURITY = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The camera is for scanning and for photographing receipts, on our own pages only.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    // Door machines call /iclock/* and /d/KEY/iclock/* with very simple software: their answers stay bare.
    const pages = "/((?!iclock/|d/[^/]+/iclock/).*)";
    return [
      { source: pages, headers: SECURITY },
      // Only once a visitor really came over https. Not for subdomains: the door gateway has to stay on plain http.
      { source: pages, has: [{ type: "header", key: "x-forwarded-proto", value: "https" }], headers: [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] },
      // These addresses are secrets themselves, so they are never passed on to another site.
      ...["/link/:path*", "/p/:path*"].map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "no-referrer" }] })),
    ];
  },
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
