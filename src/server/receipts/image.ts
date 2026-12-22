/** Larger than any phone photo. Stops a tiny file that unpacks to gigabytes. */
export const MAX_PIXELS = 50_000_000;

export type ImageKind = { mime: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp"; width: number; height: number };

/** What the file really is, from its first bytes, whatever its name says. "heic" is told apart to explain what to do. */
export function sniffImage(b: Uint8Array): ImageKind | "heic" | null {
  const d = Buffer.from(b.buffer, b.byteOffset, b.byteLength);
  const at = (i: number, s: string) => d.length >= i + s.length && d.toString("latin1", i, i + s.length) === s;
  if (at(4, "ftyp") && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|avif)/.test(d.toString("latin1", 8, 12))) return "heic";
  if (d.length > 24 && d[0] === 0x89 && at(1, "PNG\r\n\x1a\n") && at(12, "IHDR")) return ok("image/png", "png", d.readUInt32BE(16), d.readUInt32BE(20));
  if (d.length > 30 && at(0, "RIFF") && at(8, "WEBP")) {
    if (at(12, "VP8X")) return ok("image/webp", "webp", 1 + d.readUIntLE(24, 3), 1 + d.readUIntLE(27, 3));
    if (at(12, "VP8L")) { const v = d.readUInt32LE(21); return ok("image/webp", "webp", 1 + (v & 0x3fff), 1 + ((v >>> 14) & 0x3fff)); }
    if (at(12, "VP8 ")) return ok("image/webp", "webp", d.readUInt16LE(26) & 0x3fff, d.readUInt16LE(28) & 0x3fff);
    return null;
  }
  if (d.length > 4 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) {
    let i = 2;
    while (i + 9 < d.length) {
      if (d[i] !== 0xff) return null;
      const m = d[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok("image/jpeg", "jpg", d.readUInt16BE(i + 7), d.readUInt16BE(i + 5));
      if (m === 0xda || m === 0xd9) return null;
      i += 2 + d.readUInt16BE(i + 2);
    }
  }
  return null;
}
const ok = (mime: ImageKind["mime"], ext: ImageKind["ext"], width: number, height: number): ImageKind | null =>
  width > 0 && height > 0 && width * height <= MAX_PIXELS ? { mime, ext, width, height } : null;
