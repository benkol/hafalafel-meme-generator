// Small helpers shared by the public submission routes and the admin API.
import type { Context } from "hono";
import type { App, Env } from "./index";

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** Salted hash of the visitor's IP, for rate limits. The raw IP is never stored. */
export async function ipHash(c: Context<App>) {
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  const key = await crypto.subtle.importKey("raw", enc.encode(c.env.FONT_SECRET || "dev"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`ip:${ip}`))).slice(0, 32);
}

export function slugify(s: string | null | undefined) {
  return (s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** A slug that no other template uses. */
export async function uniqueSlug(env: Env, wanted: string, id: number, exceptId?: number) {
  const base = slugify(wanted) || `t-${id}`;
  for (let n = 1; n < 50; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const row = await env.DB.prepare("select id from templates where slug = ?").bind(slug).first<{ id: number }>();
    if (!row || row.id === exceptId) return slug;
  }
  return `${base}-${id}`;
}

export function hamming(a: string, b: string) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
}
// Browser and server resize a little differently, so allow more bits than the migration (4). It only warns.
export const DUP_DISTANCE = 10;

/** Near-duplicate published templates for an image hash. */
export async function findDuplicates(env: Env, phash: string | null, exceptId?: number) {
  if (!phash || !/^[0-9a-f]{16}$/.test(phash)) return [];
  const { results } = await env.DB.prepare("select id, slug, title_he, title_en, image_key, phash from templates where phash is not null and status = 'published'").all<{
    id: number; slug: string; title_he: string | null; title_en: string | null; image_key: string; phash: string;
  }>();
  return results
    .filter((r) => r.id !== exceptId && /^[0-9a-f]{16}$/.test(r.phash))
    .map((r) => ({ ...r, distance: hamming(phash, r.phash) }))
    .filter((r) => r.distance <= DUP_DISTANCE)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5)
    .map(({ phash: _p, ...r }) => r);
}

export async function audit(c: Context<App>, action: string, entity: string, entityId: string | number | null, diff?: unknown) {
  const email = c.get("adminEmail") ?? "unknown";
  await c.env.DB.prepare("insert into audit_log (admin_email, action, entity, entity_id, diff) values (?, ?, ?, ?, ?)")
    .bind(email, action, entity, entityId === null ? null : String(entityId), diff === undefined ? null : JSON.stringify(diff))
    .run();
}

/**
 * An image from a multipart form: WebP, or JPEG from browsers that can't encode WebP (older Safari).
 * Checked by its magic bytes, at most `max` bytes. Keys keep the .webp name; the stored content type is right.
 */
export async function imageFrom(form: FormData, name: string, max: number): Promise<{ buf: ArrayBuffer; type: string } | null> {
  const f = form.get(name);
  if (!(f instanceof File) || f.size === 0 || f.size > max) return null;
  const buf = await f.arrayBuffer();
  const b = new Uint8Array(buf, 0, Math.min(12, buf.byteLength));
  const webp = b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  return webp ? { buf, type: "image/webp" } : jpeg ? { buf, type: "image/jpeg" } : png ? { buf, type: "image/png" } : null;
}

export const str = (form: FormData, name: string, max = 300) => {
  const v = form.get(name);
  if (typeof v !== "string") return null;
  const t = v.trim().slice(0, max);
  return t || null;
};
export const int = (form: FormData, name: string) => {
  const n = Number(form.get(name));
  return Number.isInteger(n) && n > 0 && n <= 10000 ? n : null;
};
export const cleanUrl = (v: string | null) => {
  if (!v) return null;
  try {
    const u = new URL(v);
    return /^https?:$/.test(u.protocol) ? u.toString() : null;
  } catch {
    return null;
  }
};

export const PUBLIC_CACHE = "public, max-age=31536000, immutable";
/** Thumbnail key that goes with a full-size key: templates/1/full.webp -> templates/1/thumb.webp (also full-v2.webp). */
export const thumbKey = (fullKey: string) => fullKey.replace(/full(-[\w]+)?\.webp$/, "thumb$1.webp");
