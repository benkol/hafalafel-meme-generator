// Public suggestions: a new template, or a sticker from the editor. Both land in the moderation queue
// as "pending", with their images in the PRIVATE bucket until an admin approves them.
import { Hono, type Context } from "hono";
import type { App } from "./index";
import { cleanUrl, imageFrom, int, ipHash, str } from "./lib";
import { turnstileOk } from "./turnstile";

const PER_DAY = 10;
export const submitRoutes = new Hono<App>();

async function guard(c: Context<App>, form: FormData) {
  const site = c.req.header("Sec-Fetch-Site");
  if (site && site !== "same-origin") return c.json({ error: "forbidden" }, 403);
  if (!(await turnstileOk(c, str(form, "token", 4096)))) return c.json({ error: "captcha" }, 400);
  const ip = await ipHash(c);
  const n = await c.env.DB.prepare("select count(*) as n from submissions where ip_hash = ? and created_at > unixepoch() - 86400")
    .bind(ip)
    .first<{ n: number }>();
  if ((n?.n ?? 0) >= PER_DAY) return c.json({ error: "rate_limited" }, 429);
  return ip;
}

const placeholder = () => `pending-${crypto.randomUUID().slice(0, 12)}`;

submitRoutes.post("/template", async (c) => {
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "bad_request" }, 400);
  const ip = await guard(c, form);
  if (typeof ip !== "string") return ip;

  const titleHe = str(form, "titleHe", 120);
  const titleEn = str(form, "titleEn", 120);
  const full = await imageFrom(form, "full", 3_000_000);
  const thumb = await imageFrom(form, "thumb", 500_000);
  const w = int(form, "w"), h = int(form, "h");
  if ((!titleHe && !titleEn) || !full || !thumb || !w || !h) return c.json({ error: "missing_fields" }, 400);
  const phash = str(form, "phash", 16);
  const temp = placeholder();

  const row = await c.env.DB.prepare(
    `insert into templates (slug, title_he, title_en, description_he, info_url, origin, status, image_key, width, height, phash)
     values (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?) returning id`,
  )
    .bind(temp, titleHe, titleEn, str(form, "desc", 400), cleanUrl(str(form, "info", 500)), form.get("origin") === "il" ? "il" : "intl", temp, w, h, phash && /^[0-9a-f]{16}$/.test(phash) ? phash : null)
    .first<{ id: number }>();
  const id = row!.id;
  const key = `pending/templates/${id}/full.webp`;
  await Promise.all([
    c.env.PRIVATE.put(key, full.buf, { httpMetadata: { contentType: full.type } }),
    c.env.PRIVATE.put(`pending/templates/${id}/thumb.webp`, thumb.buf, { httpMetadata: { contentType: thumb.type } }),
  ]);
  await c.env.DB.batch([
    c.env.DB.prepare("update templates set image_key = ?, slug = ? where id = ?").bind(key, `pending-${id}`, id),
    c.env.DB.prepare("insert into submissions (kind, entity_id, submitter_name, submitter_email, ip_hash, note) values ('template', ?, ?, ?, ?, ?)").bind(
      id, str(form, "name", 80), str(form, "email", 160), ip, str(form, "note", 500),
    ),
  ]);
  return c.json({ ok: true });
});

submitRoutes.post("/sticker", async (c) => {
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "bad_request" }, 400);
  const ip = await guard(c, form);
  if (typeof ip !== "string") return ip;

  const img = await imageFrom(form, "file", 1_500_000);
  const w = int(form, "w"), h = int(form, "h");
  if (!img || !w || !h) return c.json({ error: "missing_fields" }, 400);
  const temp = placeholder();
  const row = await c.env.DB.prepare("insert into stickers (name_he, status, image_key, width, height, sort_order) values (?, 'pending', ?, ?, ?, 9999) returning id")
    .bind(str(form, "name", 80), temp, w, h)
    .first<{ id: number }>();
  const id = row!.id;
  const key = `pending/stickers/${id}.webp`;
  await c.env.PRIVATE.put(key, img.buf, { httpMetadata: { contentType: img.type } });
  await c.env.DB.batch([
    c.env.DB.prepare("update stickers set image_key = ? where id = ?").bind(key, id),
    c.env.DB.prepare("insert into submissions (kind, entity_id, submitter_name, ip_hash, note) values ('sticker', ?, ?, ?, ?)").bind(
      id, str(form, "submitter", 80), ip, str(form, "note", 500),
    ),
  ]);
  return c.json({ ok: true });
});
