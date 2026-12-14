import { Hono } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { and, desc, eq } from "drizzle-orm";
import * as schema from "../db/schema";

export type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  PRIVATE: R2Bucket;
  ASSETS: Fetcher;
  MEDIA_BASE_URL: string;
};

const app = new Hono<{ Bindings: Env }>().basePath("/api");

app.get("/health", async (c) => {
  const row = await c.env.DB.prepare("select count(*) as n from templates").first<{ n: number }>();
  return c.json({ ok: true, templates: row?.n ?? 0 });
});

// Published catalog: one cached JSON file the browser searches locally.
app.get("/catalog", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select({
      id: schema.templates.id,
      slug: schema.templates.slug,
      he: schema.templates.titleHe,
      en: schema.templates.titleEn,
      desc: schema.templates.descriptionHe,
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
  return c.json({ mediaBase: c.env.MEDIA_BASE_URL, templates: rows });
});

app.get("/stickers", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const rows = await db
    .select()
    .from(schema.stickers)
    .where(and(eq(schema.stickers.status, "published")))
    .orderBy(schema.stickers.sortOrder);
  c.header("Cache-Control", "public, max-age=60, s-maxage=600");
  return c.json({ mediaBase: c.env.MEDIA_BASE_URL, stickers: rows });
});

app.notFound((c) => c.json({ error: "not_found" }, 404));

export default app;
