// Server-side bits for pages that link previews and search engines read.
import type { Context } from "hono";
import { mediaBase, type App } from "./index";
import { mergedTarget } from "./merges";

type Row = { slug: string; title_he: string | null; title_en: string | null; description_he: string | null; image_key: string; width: number; height: number };

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const mediaUrl = (c: Context<App>, key: string) => {
  const base = mediaBase(c.env, c.req.url).replace(/\/$/, "");
  return new URL(`${base}/${key}`, c.req.url).toString();
};

export async function templateMetaPage(c: Context<App>) {
  const slug = decodeURIComponent(c.req.param("slug") ?? "");
  const shell = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  const t = await c.env.DB.prepare(
    "select slug, title_he, title_en, description_he, image_key, width, height from templates where slug = ? and status = 'published'",
  )
    .bind(slug)
    .first<Row>();
  if (!t) {
    // A template that was merged into another one: send its old link there.
    const to = await mergedTarget(c.env, { slug });
    if (to) return c.redirect(`/t/${encodeURIComponent(to.slug)}`, 301);
    return new Response(shell.body, { status: 404, headers: shell.headers });
  }

  const name = t.title_he || t.title_en || t.slug;
  const title = `${name} · מחולל הממים של הפלאפל`;
  const desc = t.description_he || `צרו מם מהתבנית "${name}" בעברית, בחינם, ישר מהטלפון.`;
  const image = mediaUrl(c, t.image_key);
  const canonical = new URL(`/t/${encodeURIComponent(t.slug)}`, c.req.url).toString();
  const tags = [
    `<meta name="description" content="${esc(desc)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="מחולל הממים של הפלאפל">`,
    `<meta property="og:title" content="${esc(name)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(canonical)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:width" content="${t.width}">`,
    `<meta property="og:image:height" content="${t.height}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join("");

  const res = new HTMLRewriter()
    .on("meta[data-default]", { element: (el) => void el.remove() })
    .on("title", { element: (el) => void el.setInnerContent(title) })
    .on("head", { element: (el) => void el.append(tags, { html: true }) })
    .transform(shell);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "public, max-age=0, s-maxage=600");
  return new Response(res.body, { status: 200, headers });
}

export async function legacyRedirect(c: Context<App>) {
  const file = c.req.query("image") ?? "";
  const name = file.split("/").pop() ?? "";
  const found = name
    ? await c.env.DB.prepare("select id, slug, status from templates where legacy_file = ?").bind(name).first<{ id: number; slug: string; status: string }>()
    : null;
  const row = found?.status === "published" ? found : found ? await mergedTarget(c.env, { id: found.id }) : null;
  return c.redirect(row ? `/t/${encodeURIComponent(row.slug)}` : "/", 301);
}

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Every published template page, so search engines can find /t/<slug>. ~2,300 rows, well under the 50,000 URL limit. */
export async function sitemap(c: Context<App>) {
  const { results } = await c.env.DB.prepare(
    "select slug, updated_at from templates where status = 'published' order by published_at desc, id desc",
  ).all<{ slug: string; updated_at: number }>();
  const origin = new URL(c.req.url).origin;
  const day = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);
  const urls = [
    `<url><loc>${origin}/</loc></url>`,
    ...results.map(
      (r) => `<url><loc>${xmlEsc(`${origin}/t/${encodeURIComponent(r.slug)}`)}</loc>${r.updated_at ? `<lastmod>${day(r.updated_at)}</lastmod>` : ""}</url>`,
    ),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return c.body(body, 200, { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" });
}

export function robots(c: Context<App>) {
  const origin = new URL(c.req.url).origin;
  const body = ["User-agent: *", "Disallow: /admin", "Disallow: /api/", "Disallow: /edit", "", `Sitemap: ${origin}/sitemap.xml`, ""].join("\n");
  return c.text(body, 200, { "Cache-Control": "public, max-age=86400" });
}
