import type { MetadataRoute } from "next";
import { absolute } from "@/lib/site";

/** Search engines and AI assistants are welcome on the public pages. A crawler that finds its own name ignores the "*" rules, so all share one list. */
const WELCOME = ["*", "OAI-SearchBot", "ChatGPT-User", "GPTBot", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Applebot-Extended"];

export default function robots(): MetadataRoute.Robots {
  return {
    // "/app$" and "/app/", not "/app": that would also shut out /apple-icon.png. Sign-in pages stay readable, because they say "noindex" themselves.
    rules: { userAgent: WELCOME, allow: "/", disallow: ["/app$", "/app/", "/admin", "/api/", "/p/", "/link/", "/c/", "/d/", "/iclock"] },
    sitemap: absolute("/sitemap.xml"),
  };
}
