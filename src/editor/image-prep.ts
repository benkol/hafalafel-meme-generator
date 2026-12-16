// Prepare user images for the canvas: decode, shrink very large photos, and hand back an object URL.

export async function decode(blob: Blob): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

const dims = (s: ImageBitmap | HTMLImageElement) =>
  "naturalWidth" in s ? { w: s.naturalWidth, h: s.naturalHeight } : { w: s.width, h: s.height };

/** Draw into a canvas no larger than maxSide. */
export async function toCanvas(blob: Blob, maxSide: number) {
  const src = await decode(blob);
  const { w, h } = dims(src);
  if (!w || !h) throw new Error("empty image");
  const k = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  if ("close" in src) src.close();
  return c;
}

export const canvasToBlob = (c: HTMLCanvasElement, type = "image/png", q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), type, q));

/** A background photo: at most 2000 px on the long side. GIFs and PNGs keep their format if small enough. */
export async function prepareBackground(blob: Blob): Promise<string> {
  const c = await toCanvas(blob, 2000);
  const out = await canvasToBlob(c, "image/jpeg", 0.92);
  return URL.createObjectURL(out);
}
