import { Hono, type Context } from "hono";
import { drizzle } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { fontRoutes } from "./font";
import { templateMetaPage, legacyRedirect, sitemap, robots } from "./pages";
import { fetchImage } from "./fetch-image";
import { submitRoutes } from "./submit";
import { adminRoutes } from "./admin";
import { shareRoutes, sharedMemePage } from "./share";
import { getMerges } from "./merges";
import { snapshot } from "./snapshot";

export type Env = {
  DB: D1Database;
  MEDIA: R2Bucket;
  PRIVATE: R2Bucket;
  ASSETS: Fetcher;
  /** Where public images live: https://media.hafalafel.com, or "/media" to serve them through this Worker. */
  MEDIA_BASE_URL: string;
  /** Secret for Impacta font tokens. Set with the cf CLI as a secret; locally in .dev.vars. */
  FONT_SECRET?: string;
  /** Cloudflare Access team domain, e.g. "hafalafel.cloudflareaccess.com", and the Access application's AUD tag. */
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Turnstile (anti-spam on the suggestion forms). The site key is public; the secret is a Worker secret. */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
};

export type App = { Bindings: Env; Variables: { adminEmail?: string } };

const app = new Hono<App>();

/** Public image base. On localhost the local R2 bucket is served through this Worker at /media. */
export const mediaBase = (env: Env, url: string) =>
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname) ? "/media" : env.MEDIA_BASE_URL;
const api = new Hono<App>();

api.get("/health", async (c) => {
  const { templates } = await getCatalog(c);
  return c.json({ ok: true, templates: templates.length });
});

export type CatalogRow = {
  id: number; slug: string; he: string | null; en: string | null; desc: string | null; info: string | null; origin: string;
  featured: number; key: string; w: number; h: number; opens: number | null; aliases: string | null;
};

/** Published templates (most opened first) and merges. From the snapshot, rebuilt from D1 at most once an hour or after an admin change. */
export const getCatalog = (c: Context<App>) =>
  snapshot(c, "catalog", 3600, async () => {
    const { results } = await c.env.DB.prepare(
      `select t.id, t.slug, t.title_he as he, t.title_en as en, t.description_he as desc, t.info_url as info, t.origin,
              t.is_featured = 1 as featured, t.image_key as key, t.width as w, t.height as h, s.opens_total as opens,
              (select group_concat(alias, ' ') from template_aliases a where a.template_id = t.id) as aliases
       from templates t left join template_stats s on s.template_id = t.id
       where t.status = 'published'
       order by s.opens_total desc`,
    ).all<CatalogRow>();
    // Templates merged into another one: [old id, old slug, id of the one that stays], so favourites and old links still work.
    const merged = (await getMerges(c.env)).map((m) => [m.from, m.slug, m.into] as [number, string, number]);
    return { templates: results, merged };
  });

// Published catalog: one JSON file the browser searches locally.
api.get("/catalog", async (c) => {
  const { templates, merged } = await getCatalog(c);
  c.header("Cache-Control", "public, max-age=60");
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), templates, merged });
});

api.get("/stickers", async (c) => {
  const rows = await snapshot(c, "stickers", 86400, () =>
    drizzle(c.env.DB, { schema })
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
      .orderBy(schema.stickers.sortOrder),
  );
  c.header("Cache-Control", "public, max-age=60");
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), stickers: rows });
});

// Pinned and licensed fonts for the editor's font picker. File keys are never sent.
api.get("/fonts", async (c) => {
  const rows = await snapshot(c, "fonts", 86400, () =>
    drizzle(c.env.DB, { schema })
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
      .orderBy(schema.fonts.sortOrder),
  );
  c.header("Cache-Control", "public, max-age=60");
  return c.json({ fonts: rows });
});

// Usage counts. The browser sends each event at most once per template (or search) per day.
// Nothing about the visitor is stored: no cookies, IPs or ids, only daily counters.
const EVENTS = { open: "opens", download: "downloads", share: "shares" } as const;
type TrackBody = { id?: unknown; e?: unknown; q?: unknown; n?: unknown };
api.post("/track", async (c) => {
  const body = await c.req.json<TrackBody>().catch(() => ({}) as TrackBody);
  if (body.e === "visit" || body.e === "search") return siteEvent(c.env, body);
  const id = Number(body.id);
  const col = EVENTS[body.e as keyof typeof EVENTS];
  if (!Number.isInteger(id) || id <= 0 || !col) return c.json({ error: "bad_request" }, 400);
  const day = new Date().toISOString().slice(0, 10);
  const total = `${col}_total`;
  // Checked against the catalog snapshot, not D1. A merged template's events count for the template it was merged into.
  const { templates, merged } = await getCatalog(c);
  const liveId = templates.some((t) => t.id === id) ? id : merged.find((m) => m[0] === id)?.[2];
  const live = liveId !== undefined && templates.some((t) => t.id === liveId) ? { id: liveId } : null;
  if (!live) return c.body(null, 204);
  await c.env.DB.batch([
    c.env.DB.prepare(
      `insert into template_stats (template_id, ${total}, last_used_at) values (?1, 1, unixepoch())
       on conflict(template_id) do update set ${total} = ${total} + 1, last_used_at = unixepoch()`,
    ).bind(live.id),
    c.env.DB.prepare(
      `insert into usage_daily (day, template_id, ${col}) values (?1, ?2, 1)
       on conflict(day, template_id) do update set ${col} = ${col} + 1`,
    ).bind(day, live.id),
  ]);
  return c.body(null, 204);
});

/** Same rules as the home page search box (src/lib/catalog.ts normalize), so the admin sees one row per query. */
export function normalizeQuery(s: string) {
  const FINALS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0591-\u05C7\u0300-\u036F]/g, "")
    .replace(/[ךםןףץ]/g, (ch) => FINALS[ch])
    .replace(/["'`׳״’‘“”\-_.,!?:;()[\]/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

async function siteEvent(env: Env, body: TrackBody) {
  const day = new Date().toISOString().slice(0, 10);
  try {
    if (body.e === "visit") {
      await env.DB.prepare(
        "insert into site_daily (day, visits) values (?1, 1) on conflict(day) do update set visits = visits + 1",
      ).bind(day).run();
    } else {
      const q = normalizeQuery(typeof body.q === "string" ? body.q : "");
      if (q.length < 2) return new Response(null, { status: 204 });
      const miss = Number(body.n) === 0 ? 1 : 0;
      await env.DB.prepare(
        `insert into search_daily (day, q, searches, misses) values (?1, ?2, 1, ?3)
         on conflict(day, q) do update set searches = searches + 1, misses = misses + ?3`,
      ).bind(day, q, miss).run();
      // Keep about half a year of searches. Runs on roughly 1 in 200 searches.
      if (Math.random() < 0.005) await env.DB.prepare("delete from search_daily where day < date('now', '-180 days')").run();
    }
  } catch (e) {
    // Before the analytics migration runs the tables don't exist; counting is best-effort anyway.
    console.warn("track failed", e);
  }
  return new Response(null, { status: 204 });
}

// Locally, TURNSTILE_SECRET=dev-skip in .dev.vars turns the anti-spam widget off.
api.get("/config", (c) =>
  c.json({ turnstileSiteKey: c.env.TURNSTILE_SECRET === "dev-skip" ? "" : c.env.TURNSTILE_SITE_KEY || "" }),
);
api.get("/fetch-image", fetchImage);
api.route("/submit", submitRoutes);
api.route("/share", shareRoutes);
api.route("/admin", adminRoutes);
api.route("/font", fontRoutes);
api.notFound((c) => c.json({ error: "not_found" }, 404));
app.route("/api", api);

// Public images through the Worker. Used locally and until media.hafalafel.com is attached to the bucket.
app.get("/media/*", async (c) => {
  const key = decodeURIComponent(c.req.path.slice("/media/".length));
  if (!/^(templates\/\d+\/(full|thumb)(-[a-z0-9]+)?\.webp|stickers\/\d+(-[a-z0-9]+)?\.webp|shared\/[A-Za-z0-9]{7}(-og)?\.(jpg|png|webp))$/.test(key)) return c.notFound();
  const obj = await c.env.MEDIA.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: { "Content-Type": obj.httpMetadata?.contentType ?? "image/webp", "Cache-Control": "public, max-age=31536000, immutable", ETag: obj.httpEtag },
  });
});

// Template pages get a real title and WhatsApp/Google preview; the React app takes over in the browser.
app.get("/t/:slug", templateMetaPage);
// Stored share links: the meme with a WhatsApp/Facebook preview.
app.get("/m/:code", sharedMemePage);
// Old links: generator.php?image=<old file name>
app.get("/generator.php", legacyRedirect);
// Search engines: list of all template pages.
app.get("/sitemap.xml", sitemap);
app.get("/robots.txt", robots);

export default app;
