"use client";

/** Vercel refuses requests over 4.5 MB, and phone networks are slow, so large pictures are made smaller before they leave the phone. */
const SEND_AS_IS = 1_500_000;
const MOST = 4_000_000;
const SENDABLE = ["image/jpeg", "image/png", "image/webp"];

/** Some iPhones can show a HEIC photo in the page but not open it the fast way. */
async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch {
    const url = URL.createObjectURL(file);
    try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
  }
}

export async function shrinkImage(file: File): Promise<File> {
  if (SENDABLE.includes(file.type) && file.size <= SEND_AS_IS) return file;
  try {
    const bmp = await decode(file);
    for (const [side, quality] of [[2400, 0.85], [1800, 0.75], [1400, 0.6]] as const) {
      const k = Math.min(1, side / Math.max(bmp.width, bmp.height)); // an opened picture that isn't on the page has its own size as width and height
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * k);
      canvas.height = Math.round(bmp.height * k);
      const g = canvas.getContext("2d")!;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, canvas.width, canvas.height);
      g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", quality));
      if (blob && blob.size <= MOST) return new File([blob], "receipt.jpg", { type: "image/jpeg" });
    }
  } catch { /* this browser can't open it (HEIC on Android, a damaged file): the server explains what to do */ }
  return file;
}
/** Puts the picture in a form. Throws when it is still too large to send. */
export async function uploadForm(file: File): Promise<FormData> {
  const small = await shrinkImage(file);
  if (small.size > MOST) throw new TooBig();
  const f = new FormData();
  f.append("file", small, "receipt");
  return f;
}
export class TooBig extends Error { constructor() { super("That picture is too large. Take a screenshot of it and send that."); } }
