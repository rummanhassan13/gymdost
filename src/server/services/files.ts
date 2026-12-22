import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile as readDisk, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { MAX_UPLOAD } from "@/lib/inbox";
import { sha256 } from "../crypto";
import type { Tx } from "../db";
import { AppError } from "../errors";
import { sniffImage } from "../receipts/image";

/* ---------- where files live ---------- */
/** Private storage. Nothing in it has a public address: files are only handed out by GET /api/files/:id. */
export interface Storage {
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  get(key: string): Promise<Uint8Array | null>;
  remove(key: string): Promise<void>;
}

const KEY = /^[0-9a-f-]{36}\/[a-z]+\/[0-9a-f-]{36}\.[a-z]{3,4}$/;
const checked = (key: string) => { if (!KEY.test(key)) throw new Error("Bad storage key"); return key; };

/** Cloudflare R2 through its S3 API. */
function r2(): Storage {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env;
  const base = `${(process.env.R2_ENDPOINT || `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`).replace(/\/$/, "")}/${R2_BUCKET}`;
  const aws = new AwsClient({ accessKeyId: R2_ACCESS_KEY_ID!, secretAccessKey: R2_SECRET_ACCESS_KEY!, service: "s3", region: "auto", retries: 2 });
  const call = (method: string, key: string, init: RequestInit = {}) => aws.fetch(`${base}/${checked(key)}`, { method, signal: AbortSignal.timeout(20_000), ...init });
  return {
    async put(key, bytes, mime) {
      const r = await call("PUT", key, { body: bytes as BodyInit, headers: { "content-type": mime } });
      if (!r.ok) throw new Error(`R2 refused the upload (${r.status})`);
    },
    async get(key) {
      const r = await call("GET", key);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`R2 refused the download (${r.status})`);
      return new Uint8Array(await r.arrayBuffer());
    },
    async remove(key) {
      const r = await call("DELETE", key);
      if (!r.ok && r.status !== 404) throw new Error(`R2 refused the delete (${r.status})`);
    },
  };
}

/** A folder on this machine: for development, or an ordinary server with its own disk and backups. */
function disk(): Storage {
  const at = (key: string) => path.join(/* turbopackIgnore: true */ path.resolve(/* turbopackIgnore: true */ process.env.FILES_DIR || "./.files"), checked(key));
  return {
    async put(key, bytes) {
      const file = at(key), part = `${file}.part`;
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(part, bytes, { mode: 0o600 });
      await rename(part, file);
    },
    get: (key) => readDisk(at(key)).then((b) => new Uint8Array(b), (e) => { if (e.code === "ENOENT") return null; throw e; }),
    remove: (key) => rm(at(key), { force: true }),
  };
}

export function storage(): Storage {
  const set = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"].filter((k) => process.env[k]).length + (process.env.R2_ACCOUNT_ID || process.env.R2_ENDPOINT ? 1 : 0);
  if (set === 4) return r2();
  if (set > 0) throw new Error("R2 is only partly set up: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET are all needed");
  if (process.env.VERCEL) throw new Error("Vercel has no lasting disk. Set the R2_ variables (see .env.example)");
  return disk();
}

/* ---------- saving and reading ---------- */
export interface StoredFile { id: string; storageKey: string; mime: string; size: number; sha256: string }

/** Checks what the picture really is and stores it. The same picture sent twice to one gym is stored once. */
export async function saveFile(tx: Tx, gymId: string, f: { bytes: Uint8Array; mime?: string; kind: string }): Promise<StoredFile> {
  if (!f.bytes.byteLength) throw new AppError("empty_file", "That file is empty. Choose the screenshot again.");
  if (f.bytes.byteLength > MAX_UPLOAD) throw tooBig();
  const img = sniffImage(f.bytes);
  if (img === "heic") throw new AppError("heic", "This is an iPhone HEIC photo, which can't be opened here. Take a screenshot of it and upload that.", 415);
  if (!img) throw new AppError("bad_image", "Upload a picture of the receipt: JPG, PNG or WebP.", 415);
  if (!/^[a-z]+$/.test(f.kind)) throw new Error("Bad file kind");
  const sha = sha256(f.bytes);
  await tx`select pg_advisory_xact_lock(hashtext(${`file:${gymId}:${sha}`}))`;
  const [same] = await tx`select id, storage_key, mime, size, sha256 from files where gym_id = ${gymId} and sha256 = ${sha} and kind = ${f.kind} order by created_at limit 1`;
  if (same) return same as unknown as StoredFile;
  const key = `${gymId}/${f.kind}/${randomUUID()}.${img.ext}`;
  const [row] = await tx`insert into files (gym_id, storage_key, mime, size, sha256, kind) values (${gymId}, ${key}, ${img.mime}, ${f.bytes.byteLength}, ${sha}, ${f.kind}) returning id, storage_key, mime, size, sha256`;
  await storage().put(key, f.bytes, img.mime); // a failure here undoes the row
  return row as unknown as StoredFile;
}

/** `gymId` is checked as well as row security, because jobs read without it. */
export async function readFile(tx: Tx, gymId: string, id: string): Promise<StoredFile | null> {
  const [f] = await tx`select id, storage_key, mime, size, sha256 from files where id = ${id} and gym_id = ${gymId}`;
  return (f as unknown as StoredFile) ?? null;
}
export const fileBytes = (f: Pick<StoredFile, "storageKey">) => storage().get(f.storageKey);

const tooBig = () => new AppError("too_big", "That picture is larger than 6 MB. Send a screenshot instead of a photo.", 413);

/**
 * Reads an upload form without trusting its size: stops as soon as more than the limit has arrived.
 * Vercel itself refuses requests over 4.5 MB, so the pages shrink large pictures before sending them.
 */
export async function readUpload(req: Request): Promise<{ bytes: Uint8Array; form: FormData }> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) throw new AppError("bad_request", "Choose a picture to upload.");
  const limit = MAX_UPLOAD + 64 * 1024;
  if (Number(req.headers.get("content-length") ?? 0) > limit) throw tooBig();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const c of (req.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    if ((size += c.byteLength) > limit) throw tooBig();
    chunks.push(c);
  }
  const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": type } }).formData().catch(() => { throw new AppError("bad_request", "The upload was cut off. Try again."); });
  const file = form.get("file");
  if (!file || typeof file === "string") throw new AppError("bad_request", "Choose a picture to upload.");
  return { bytes: new Uint8Array(await file.arrayBuffer()), form };
}
