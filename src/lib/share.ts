// Stored share links: upload the finished meme, get back g.hafalafel.com/m/<code>.

const MAX_BYTES = 4_000_000;
const OG_WIDTH = 1200;

async function toJpeg(src: ImageBitmap, maxW: number, quality: number) {
  const scale = Math.min(1, maxW / src.width);
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("export failed"))), "image/jpeg", quality));
}

export class ShareError extends Error {}

/** Saves the meme and returns its short link. `image` is the exported JPEG. */
export async function createShareLink(image: Blob, templateId?: number): Promise<{ code: string; url: string }> {
  const bmp = await createImageBitmap(image);
  try {
    // Very large exports get scaled down to fit the upload limit.
    let full = image;
    for (const w of [2400, 1800, 1400]) {
      if (full.size <= MAX_BYTES) break;
      full = await toJpeg(bmp, w, 0.88);
    }
    // A small copy for WhatsApp/Facebook previews, which skip big images.
    let og = await toJpeg(bmp, OG_WIDTH, 0.8);
    if (og.size > 580_000) og = await toJpeg(bmp, 800, 0.72);

    const form = new FormData();
    form.set("image", full, "meme.jpg");
    form.set("og", og, "og.jpg");
    form.set("w", String(bmp.width));
    form.set("h", String(bmp.height));
    if (templateId) form.set("templateId", String(templateId));
    const r = await fetch("/api/share", { method: "POST", body: form });
    if (r.status === 429) throw new ShareError("שיתפתם הרבה היום. נסו שוב מחר, או הורידו את המם.");
    if (!r.ok) throw new ShareError("לא הצלחנו ליצור קישור, נסו שוב");
    return r.json();
  } finally {
    bmp.close();
  }
}

export type SharedMeme = {
  code: string;
  image: string;
  w: number;
  h: number;
  createdAt: number;
  template: { id: number; slug: string; he: string | null; en: string | null } | null;
};

export async function loadSharedMeme(code: string): Promise<SharedMeme | null> {
  const r = await fetch(`/api/share/${encodeURIComponent(code)}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`share ${r.status}`);
  return r.json();
}

/** Links to the apps people actually share memes in. */
export const shareTargets = (url: string, text: string) => [
  { name: "WhatsApp", href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
  { name: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}` },
  { name: "Telegram", href: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}` },
  { name: "X", href: `https://x.com/intent/post?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}` },
];

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
