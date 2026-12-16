// Turning an uploaded picture into the files the site stores: a full-size WebP (max 1600 px),
// a 400 px wide thumbnail and a 64-bit difference hash used to spot near-duplicate templates.
// Browsers that can't encode WebP (older Safari) send JPEG instead; the server accepts both.
import { canvasToBlob, toCanvas } from "../editor/image-prep";

async function encode(c: HTMLCanvasElement, q: number) {
  const b = await canvasToBlob(c, "image/webp", q);
  return b.type === "image/webp" ? b : canvasToBlob(c, "image/jpeg", 0.88);
}

function scaled(src: HTMLCanvasElement, w: number) {
  const k = Math.min(1, w / src.width);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(src.width * k));
  c.height = Math.max(1, Math.round(src.height * k));
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/** dHash: 9×8 greyscale, one bit per "left pixel brighter than right". Same as the migration script. */
export function dhash(src: HTMLCanvasElement) {
  // Halve step by step first: one big drawImage jump samples a few pixels instead of averaging,
  // which gives a different hash from sharp's resize in the migration script.
  let cur = src;
  while (cur.width > 36 || cur.height > 32) {
    const n = document.createElement("canvas");
    n.width = Math.max(9, Math.ceil(cur.width / 2));
    n.height = Math.max(8, Math.ceil(cur.height / 2));
    const nctx = n.getContext("2d")!;
    nctx.imageSmoothingQuality = "high";
    nctx.drawImage(cur, 0, 0, n.width, n.height);
    cur = n;
  }
  const c = document.createElement("canvas");
  c.width = 9;
  c.height = 8;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cur, 0, 0, 9, 8);
  const d = ctx.getImageData(0, 0, 9, 8).data;
  const g = (i: number) => 0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2];
  let bits = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits = (bits << 1n) | (g(y * 9 + x) > g(y * 9 + x + 1) ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}

export async function prepareTemplate(blob: Blob) {
  const full = await toCanvas(blob, 1600);
  const thumb = scaled(full, 400);
  return {
    full: await encode(full, 0.86),
    thumb: await encode(thumb, 0.72),
    w: full.width,
    h: full.height,
    phash: dhash(full),
    preview: URL.createObjectURL(await canvasToBlob(thumb, "image/png")),
  };
}

/** Stickers keep transparency, so PNG is the fallback when WebP isn't available. */
export async function prepareSticker(blob: Blob, max = 600) {
  const c = await toCanvas(blob, max);
  let out = await canvasToBlob(c, "image/webp", 0.9);
  if (out.type !== "image/webp") out = await canvasToBlob(c, "image/png");
  return { file: out, w: c.width, h: c.height };
}
