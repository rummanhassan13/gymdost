import type { NextConfig } from "next";

/* The receipt reader starts its own worker file and loads its model from disk, which the build can't see by itself. */
const READER = [
  "tesseract.js/src/**/*", "tesseract.js/package.json", "tesseract.js-core/package.json", "@tesseract.js-data/eng/4.0.0_best_int/*",
  // Which one is loaded depends on the processor. The package also ships each one a second time as .wasm.js, for browsers.
  ...["", "-simd", "-relaxedsimd"].flatMap((cpu) => ["", "-lstm"].flatMap((kind) => ["js", "wasm"].map((ext) => `tesseract.js-core/tesseract-core${cpu}${kind}.${ext}`))),
  ...["wasm-feature-detect", "is-url", "regenerator-runtime", "bmp-js", "zlibjs", "node-fetch", "whatwg-url", "tr46", "webidl-conversions"].map((p) => `${p}/**/*`),
].map((p) => `node_modules/${p}`);

const nextConfig: NextConfig = {
  // BUILD_STANDALONE=1 makes a folder that runs on an ordinary server without installing packages.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  serverExternalPackages: ["tesseract.js"],
  outputFileTracingIncludes: { "/api/inbox": READER, "/api/pay/*": READER, "/api/jobs/tick": READER },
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
