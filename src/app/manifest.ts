import type { MetadataRoute } from "next";
import icon192 from "@/components/landing/img/app-icon-192.png";
import icon512 from "@/components/landing/img/app-icon-512.png";

/** The name and icon when someone puts Nafaro on their phone's home screen. It opens in the browser as before. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nafaro", short_name: "Nafaro", start_url: "/app", display: "browser", background_color: "#18252b", theme_color: "#18252b",
    icons: [icon192, icon512].map((i) => ({ src: i.src, sizes: `${i.width}x${i.height}`, type: "image/png" })),
  };
}
