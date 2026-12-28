import type { MetadataRoute } from "next";
import { PAGES } from "@/lib/seo";
import { absolute } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return Object.values(PAGES).map((p) => ({ url: absolute(p.path), lastModified: p.changed, images: [absolute(p.share.src)] }));
}
