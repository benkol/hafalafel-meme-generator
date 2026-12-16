// Getting a user's own image into the app: file, link or clipboard. Everything becomes a Blob.

export const MAX_BYTES = 15 * 1024 * 1024;

export class ImageError extends Error {}

export function checkImage(blob: Blob) {
  if (!blob.type.startsWith("image/")) throw new ImageError("הקובץ אינו תמונה");
  if (blob.size > MAX_BYTES) throw new ImageError("התמונה גדולה מדי (עד 15MB)");
  return blob;
}

/** Try the image directly (works when the site allows it), otherwise through our image-only fetcher. */
export async function blobFromUrl(raw: string): Promise<Blob> {
  let url: URL;
  try {
    url = new URL(raw.trim());
    if (!/^https?:$/.test(url.protocol)) throw 0;
  } catch {
    throw new ImageError("הקישור לא תקין");
  }
  try {
    const r = await fetch(url, { mode: "cors", credentials: "omit" });
    if (r.ok) {
      const b = await r.blob();
      if (b.type.startsWith("image/")) return checkImage(b);
    }
  } catch {
    /* blocked by CORS: fall through */
  }
  const r = await fetch(`/api/fetch-image?url=${encodeURIComponent(url.toString())}`);
  if (r.status === 413) throw new ImageError("התמונה גדולה מדי (עד 10MB)");
  if (!r.ok) throw new ImageError("לא הצלחנו לטעון תמונה מהקישור הזה");
  return checkImage(await r.blob());
}

/** Read an image from the clipboard (needs a user gesture; browsers ask for permission). */
export async function blobFromClipboard(): Promise<Blob> {
  if (!navigator.clipboard?.read) throw new ImageError("הדפדפן לא מאפשר הדבקה מכאן. נסו Ctrl+V");
  let items: ClipboardItems;
  try {
    items = await navigator.clipboard.read();
  } catch {
    throw new ImageError("אין גישה ללוח. נסו Ctrl+V");
  }
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith("image/"));
    if (type) return checkImage(await item.getType(type));
  }
  throw new ImageError("אין תמונה בלוח");
}

/** Image from a paste event (Ctrl+V / long-press paste). */
export function blobFromPaste(e: ClipboardEvent): Blob | null {
  for (const item of e.clipboardData?.items ?? []) if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile();
  return null;
}

// Hand-off from the gallery to the editor for "your own image" (kept in memory only).
let pending: Blob | null = null;
export const setPendingImage = (b: Blob) => void (pending = b);
export const takePendingImage = () => {
  const b = pending;
  pending = null;
  return b;
};
