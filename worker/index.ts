import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { fontRoutes } from "./font";
import { templateMetaPage, legacyRedirect } from "./pages";
import { fetchImage } from "./fetch-image";

export type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  PRIVATE: R2Bucket;
  ASSETS: Fetcher;
  /** Where public images live: https://media.hafalafel.com, or "/media" to serve them through this Worker. */
  MEDIA_BASE_URL: string;
  /** Secret for Impacta font tokens. Set with the cf CLI as a secret; locally in .dev.vars. */
  FONT_SECRET?: string;
};

export type App = { Bindings: Env };

const app = new Hono<App>();

/** Public image base. On localhost the local R2 bucket is served through this Worker at /media. */
export const mediaBase = (env: Env, url: string) =>
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname) ? "/media" : env.MEDIA_BASE_URL;
const api = new Hono<App>();

api.get("/health", async (c) => {
  const row = await c.env.DB.prepare("select count(*) as n from templates").first<{ n: number }>();
  return c.json({ ok: true, templates: row?.n ?? 0 });
});

// Published catalog: one cached JSON file the browser searches locally.
api.get("/catalog", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select({
      id: schema.templates.id,
      slug: schema.templates.slug,
      he: schema.templates.titleHe,
      en: schema.templates.titleEn,
      desc: schema.templates.descriptionHe,
      info: schema.templates.infoUrl,
      origin: schema.templates.origin,
      featured: schema.templates.isFeatured,
      key: schema.templates.imageKey,
      w: schema.templates.width,
      h: schema.templates.height,
      opens: schema.templateStats.opensTotal,
    })
    .from(schema.templates)
    .leftJoin(schema.templateStats, eq(schema.templateStats.templateId, schema.templates.id))
    .where(eq(schema.templates.status, "published"))
    .orderBy(desc(schema.templateStats.opensTotal));
  c.header("Cache-Control", "public, max-age=60, s-maxage=600");
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), templates: rows });
});

api.get("/stickers", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select({
      id: schema.stickers.id,
      name: schema.stickers.nameHe,
      category: schema.stickers.category,
      key: schema.stickers.imageKey,
      w: schema.stickers.width,
      h: schema.stickers.height,
    })
    .from(schema.stickers)
    .where(and(eq(schema.stickers.status, "published")))
    .orderBy(schema.stickers.sortOrder);
  c.header("Cache-Control", "public, max-age=60, s-maxage=600");
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), stickers: rows });
});

// Pinned and licensed fonts for the editor's font picker. File keys are never sent.
api.get("/fonts", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select({
      source: schema.fonts.source,
      family: schema.fonts.family,
      label: schema.fonts.labelHe,
      weights: schema.fonts.weights,
      isDefault: schema.fonts.isDefault,
      isPinned: schema.fonts.isPinned,
      credit: schema.fonts.creditName,
      creditUrl: schema.fonts.creditUrl,
    })
    .from(schema.fonts)
    .where(eq(schema.fonts.isActive, true))
    .orderBy(schema.fonts.sortOrder);
  c.header("Cache-Control", "public, max-age=60, s-maxage=600");
  return c.json({ fonts: rows });
});

// Usage counts. The browser sends each event at most once per template per day.
const EVENTS = { open: "opens", download: "downloads", share: "shares" } as const;
api.post("/track", async (c) => {
  const body = await c.req.json<{ id?: unknown; e?: unknown }>().catch(() => ({}) as { id?: unknown; e?: unknown });
  const id = Number(body.id);
  const col = EVENTS[body.e as keyof typeof EVENTS];
  if (!Number.isInteger(id) || id <= 0 || !col) return c.json({ error: "bad_request" }, 400);
  const day = new Date().toISOString().slice(0, 10);
  const total = `${col}_total`;
  const live = await c.env.DB.prepare("select 1 from templates where id = ? and status = 'published'").bind(id).first();
  if (!live) return c.body(null, 204);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `insert into template_stats (template_id, ${total}, last_used_at) values (?1, 1, unixepoch())
       on conflict(template_id) do update set ${total} = ${total} + 1, last_used_at = unixepoch()`,
    ).bind(id),
    c.env.DB.prepare(
      `insert into usage_daily (day, template_id, ${col}) values (?1, ?2, 1)
       on conflict(day, template_id) do update set ${col} = ${col} + 1`,
    ).bind(day, id),
  ]);
  return c.body(null, 204);
});

api.get("/fetch-image", fetchImage);
api.route("/font", fontRoutes);
api.notFound((c) => c.json({ error: "not_found" }, 404));
app.route("/api", api);

// Public images through the Worker. Used locally and until media.hafalafel.com is attached to the bucket.
app.get("/media/*", async (c) => {
  const key = decodeURIComponent(c.req.path.slice("/media/".length));
  if (!/^(templates\/\d+\/(full|thumb)\.webp|stickers\/\d+\.webp)$/.test(key)) return c.notFound();
  const obj = await c.env.MEDIA.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: { "Content-Type": "image/webp", "Cache-Control": "public, max-age=31536000, immutable", ETag: obj.httpEtag },
  });
});

// Template pages get a real title and WhatsApp/Google preview; the React app takes over in the browser.
app.get("/t/:slug", templateMetaPage);
// Old links: generator.php?image=<old file name>
app.get("/generator.php", legacyRedirect);

export default app;
