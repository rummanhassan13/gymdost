/**
 * Makes the phone app's icons and install pictures from the logo's own shapes and the website's pictures. Only needed when
 * one of them changes: npx tsx scripts/app-pictures.ts
 */
import * as clock from "lucide-react/dist/esm/icons/calendar-clock.mjs";
import * as inbox from "lucide-react/dist/esm/icons/inbox.mjs";
import * as users from "lucide-react/dist/esm/icons/users.mjs";
import sharp from "sharp";
import { BOWL, BOWL_WIDTH, DOT } from "../src/components/logo-shapes";

type Shape = [string, Record<string, string>];
const OUT = "src/components/phone/img/", IRON = "#18252b";
const save = (svg: string, size: number, name: string) => sharp(Buffer.from(svg), { density: 300 }).resize(size, size).flatten({ background: IRON }).png({ compressionLevel: 9, palette: true, quality: 100 }).toFile(OUT + name);

/** Android cuts this one into a circle, a drop or a square. What matters has to stay inside a circle of 80%: the mark is half as wide as the picture. */
const side = 798.8 * 2, x = 227.3 + 798.8 / 2 - side / 2, y = 344.9 + 604.3 / 2 - side / 2;
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${side} ${side}"><rect x="${x}" y="${y}" width="${side}" height="${side}" fill="${IRON}"/>
  <path d="${BOWL}" fill="none" stroke="#fff" stroke-width="${BOWL_WIDTH}" stroke-linecap="round"/><circle cx="${DOT.x}" cy="${DOT.y}" r="${DOT.r}" fill="#f2a900"/></svg>`;
/** The little pictures in the menu that opens when you hold the app's icon */
const shortcut = (node: Shape[]) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 56 56"><rect x="-16" y="-16" width="56" height="56" fill="${IRON}"/><g fill="none" stroke="#f2a900" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
  ${node.map(([tag, { key: _, ...a }]) => `<${tag} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(" ")}/>`).join("")}</g></svg>`;

async function main() {
  for (const size of [192, 512]) await save(maskable, size, `maskable-${size}.png`);
  for (const [name, node] of [["receipts", inbox], ["members", users], ["renewals", clock]] as const) await save(shortcut((node as unknown as { __iconData: { node: Shape[] } }).__iconData.node), 192, `shortcut-${name}.png`);
  // Chrome's install window takes JPEG and PNG only
  for (const name of ["today", "members"]) await sharp(`src/components/landing/img/tour-${name}.webp`).jpeg({ quality: 78, mozjpeg: true }).toFile(`${OUT}wide-${name}.jpg`);
}
void main();
