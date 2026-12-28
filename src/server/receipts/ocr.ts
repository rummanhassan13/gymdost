import "server-only";
import path from "node:path";
import type { Worker } from "tesseract.js";
import { MAX_PIXELS } from "./image";

/**
 * Free text recognition on our own server (Tesseract). Nothing is downloaded and nothing leaves the machine:
 * the English model comes from the package @tesseract.js-data/eng.
 * One picture at a time per process; the recogniser is closed after a minute without work to give its memory back.
 */
const PAGE_TIMEOUT = 45_000;
const IDLE_CLOSE = 60_000;

let worker: Promise<Worker> | null = null;
let queue: Promise<unknown> = Promise.resolve();
let idle: NodeJS.Timeout | undefined;

async function open(): Promise<Worker> {
  const { createWorker, PSM } = await import("tesseract.js");
  const w = await createWorker("eng", 1, {
    langPath: path.join(/* turbopackIgnore: true */ process.cwd(), "node_modules/@tesseract.js-data/eng/4.0.0_best_int"),
    cacheMethod: "none",
    gzip: true,
    errorHandler: () => {}, // the promise below carries the error; without this the library throws outside it
  });
  // A crash inside the recogniser must not take the whole server down.
  ((w as unknown as { worker: NodeJS.EventEmitter }).worker).on("error", () => { worker = null; });
  await w.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_COLUMN, preserve_interword_spaces: "1", user_defined_dpi: "200" });
  return w;
}
export async function closeOcr() {
  const w = worker;
  worker = null;
  clearTimeout(idle);
  await w?.then((x) => x.terminate(), () => {});
}

/**
 * Phone screenshots read best in grey, dark on light, about 1400 pixels wide. Rebuilding the picture also drops
 * anything else hidden in the file. "jpeg" keeps the colours and is for the optional AI reader.
 */
export async function prepare(bytes: Uint8Array, o: { format: "png" | "jpeg" } = { format: "png" }): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const base = sharp(bytes, { limitInputPixels: MAX_PIXELS, pages: 1 }).rotate().flatten({ background: "#ffffff" });
  if (o.format === "jpeg") return base.resize({ width: 1568, height: 1568, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  const { data, info } = await base.resize({ width: 1400, height: 3600, fit: "inside" }).grayscale().normalise().raw().toBuffer({ resolveWithObject: true });
  let sum = 0, n = 0;
  for (let i = 0; i < data.length; i += 97) { sum += data[i]; n++; }
  const img = sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } });
  return (sum / n < 115 ? img.negate() : img).png({ compressionLevel: 3 }).toBuffer();
}

export function readText(bytes: Uint8Array): Promise<{ text: string; confidence: number }> {
  const run = async () => {
    clearTimeout(idle);
    const image = await prepare(bytes);
    let timer: NodeJS.Timeout | undefined;
    try {
      const w = await (worker ??= open());
      const r = await Promise.race([
        w.recognize(image),
        new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("Reading took too long")), PAGE_TIMEOUT); }),
      ]);
      idle = setTimeout(() => void closeOcr(), IDLE_CLOSE);
      idle.unref?.();
      return { text: r.data.text, confidence: r.data.confidence / 100 };
    } catch (e) {
      await closeOcr(); // start clean next time
      throw e instanceof Error ? e : new Error(String(e));
    } finally { clearTimeout(timer); }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}
