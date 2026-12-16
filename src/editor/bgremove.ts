// Smart sticker background removal, in the browser.
// 1. Find the background colour: the most common colour along the image border.
// 2. Flood-fill from the edges, removing only pixels close to that colour and connected to the edge,
//    so the same colour inside the sticker stays.
// 3. Soften the cut edge by about 1.5 px.

export type RGB = [number, number, number];

export function hasTransparency(d: ImageData) {
  const a = d.data;
  let n = 0;
  for (let i = 3; i < a.length; i += 4) if (a[i] < 250 && ++n > (a.length / 4) * 0.01) return true;
  return false;
}

export function detectBackground(d: ImageData): RGB {
  const { width: w, height: h, data } = d;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  const add = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const e = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    buckets.set(k, e);
  };
  for (let x = 0; x < w; x++) add(x, 0), add(x, h - 1);
  for (let y = 1; y < h - 1; y++) add(0, y), add(w - 1, y);
  let best = { n: 0, r: 255, g: 255, b: 255 };
  for (const e of buckets.values()) if (e.n > best.n) best = e;
  return best.n ? [Math.round(best.r / best.n), Math.round(best.g / best.n), Math.round(best.b / best.n)] : [255, 255, 255];
}

/** tolerance: 0–100 (percent of the largest colour distance). */
export function removeBackground(src: ImageData, color: RGB, tolerance: number): ImageData {
  const { width: w, height: h } = src;
  const out = new ImageData(new Uint8ClampedArray(src.data), w, h);
  const a = out.data;
  const max = 441.7; // sqrt(3 * 255^2)
  const tol = (tolerance / 100) * max;
  const dist = (p: number) => {
    const i = p * 4;
    const dr = a[i] - color[0], dg = a[i + 1] - color[1], db = a[i + 2] - color[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  // Flood fill from every edge pixel.
  const removed = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => {
    if (!removed[p] && a[p * 4 + 3] > 0 && dist(p) <= tol) {
      removed[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) push(x), push((h - 1) * w + x);
  for (let y = 0; y < h; y++) push(y * w), push(y * w + w - 1);
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (y > 0) push(p - w);
    if (y < h - 1) push(p + w);
  }
  for (let p = 0; p < w * h; p++) if (removed[p]) a[p * 4 + 3] = 0;

  // Soften: pixels next to the cut get partial alpha by how close they are to the background colour.
  const soft = tol * 1.6 + 8;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (removed[p]) continue;
      const edge =
        (x > 0 && removed[p - 1]) || (x < w - 1 && removed[p + 1]) || (y > 0 && removed[p - w]) || (y < h - 1 && removed[p + w]);
      if (!edge) continue;
      const d = dist(p);
      const k = Math.min(1, Math.max(0.35, (d - tol) / (soft - tol)));
      a[p * 4 + 3] = Math.round(a[p * 4 + 3] * k);
    }
  return out;
}
