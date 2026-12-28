import sharp from "sharp";
import { IRON, SPLASH } from "@/lib/phone-app";

/** Startup pictures for iPhones and iPads: one plain colour, only in the sizes of the list, made when the site is built. */
export const dynamic = "force-static";
export const dynamicParams = false;
const FILES = new Set(SPLASH.map((s) => s.file));
export const generateStaticParams = () => [...FILES].map((file) => ({ file }));

export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!FILES.has(file)) return new Response(null, { status: 404 });
  const [width, height] = file.slice(0, -4).split("x").map(Number);
  const png = await sharp({ create: { width, height, channels: 3, background: IRON } }).png({ compressionLevel: 9, palette: true }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=31536000, immutable" } });
}
