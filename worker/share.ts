// Stored share links: "Share" saves the finished meme and returns a short link, g.hafalafel.com/m/<code>.
// The image goes to the public MEDIA bucket under shared/, plus a smaller copy for WhatsApp/Facebook previews.
import { Hono, type Context } from "hono";
import { mediaBase, type App } from "./index";
import { imageFrom, int, ipHash } from "./lib";
import { esc } from "./pages";

/** Links per visitor per day. Generous: one person sharing a burst of memes is normal use. */
const PER_DAY = 60;
const MAX_BYTES = 4_000_000;
const MAX_OG_BYTES = 600_000; // WhatsApp skips preview images much larger than this
// No 0/O, 1/l/I: codes get read aloud and retyped.
const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_RE = /^[2-9a-km-zA-HJ-NP-Z]{7}$/;

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(7));
  return [...bytes].map((b) => ALPHABET[b % ALPHABET.length]).join("");
}

const ext = (type: string) => (type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg");
/** The preview copy sits next to the main image: shared/abc.jpg -> shared/abc-og.jpg */
export const ogKey = (key: string) => key.replace(/\.(\w+)$/, "-og.jpg");

type Row = {
  code: string;
  image_key: string;
  width: number;
  height: number;
  template_id: number | null;
  slug: string | null;
  title_he: string | null;
  title_en: string | null;
  created_at: number;
  views: number;
};

async function find(c: Context<App>, code: string) {
  if (!CODE_RE.test(code)) return null;
  return c.env.DB.prepare(
    `select m.code, m.image_key, m.width, m.height, m.template_id, m.created_at, m.views,
            t.slug, t.title_he, t.title_en
     from shared_memes m left join templates t on t.id = m.template_id and t.status = 'published'
     where m.code = ? and m.status = 'live'`,
  )
    .bind(code)
    .first<Row>();
}

const publicUrl = (c: Context<App>, key: string) =>
  new URL(`${mediaBase(c.env, c.req.url).replace(/\/$/, "")}/${key}`, c.req.url).toString();

export const shareRoutes = new Hono<App>();

shareRoutes.post("/", async (c) => {
  const site = c.req.header("Sec-Fetch-Site");
  if (site && site !== "same-origin") return c.json({ error: "forbidden" }, 403);
  const form = await c.req.formData().catch(() => null);
  if (!form) return c.json({ error: "bad_request" }, 400);
  const img = await imageFrom(form, "image", MAX_BYTES);
  const og = await imageFrom(form, "og", MAX_OG_BYTES);
  const w = int(form, "w"), h = int(form, "h");
  if (!img || !w || !h || (og && og.type !== "image/jpeg")) return c.json({ error: "bad_request" }, 400);

  const ip = await ipHash(c);
  const n = await c.env.DB.prepare("select count(*) as n from shared_memes where ip_hash = ? and created_at > unixepoch() - 86400")
    .bind(ip)
    .first<{ n: number }>();
  if ((n?.n ?? 0) >= PER_DAY) return c.json({ error: "rate_limited" }, 429);

  // The template is optional (own images have none) and must be a published one.
  const tid = int(form, "templateId");
  const template = tid
    ? await c.env.DB.prepare("select id from templates where id = ? and status = 'published'").bind(tid).first<{ id: number }>()
    : null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newCode();
    const key = `shared/${code}.${ext(img.type)}`;
    const res = await c.env.DB.prepare(
      "insert into shared_memes (code, image_key, template_id, width, height, ip_hash) values (?, ?, ?, ?, ?, ?) on conflict(code) do nothing",
    )
      .bind(code, key, template?.id ?? null, w, h, ip)
      .run();
    if (!res.meta.changes) continue; // code taken, try another
    const meta = { httpMetadata: { cacheControl: "public, max-age=31536000, immutable" } };
    try {
      await Promise.all([
        c.env.MEDIA.put(key, img.buf, { ...meta, httpMetadata: { ...meta.httpMetadata, contentType: img.type } }),
        og && c.env.MEDIA.put(ogKey(key), og.buf, { ...meta, httpMetadata: { ...meta.httpMetadata, contentType: "image/jpeg" } }),
      ]);
    } catch (e) {
      await c.env.DB.prepare("delete from shared_memes where code = ?").bind(code).run();
      throw e;
    }
    return c.json({ code, url: new URL(`/m/${code}`, c.req.url).toString() }, 201);
  }
  return c.json({ error: "busy" }, 503);
});

shareRoutes.get("/:code", async (c) => {
  const m = await find(c, c.req.param("code"));
  if (!m) return c.json({ error: "not_found" }, 404);
  c.header("Cache-Control", "public, max-age=60");
  return c.json({
    code: m.code,
    image: publicUrl(c, m.image_key),
    w: m.width,
    h: m.height,
    createdAt: m.created_at,
    template: m.slug ? { id: m.template_id, slug: m.slug, he: m.title_he, en: m.title_en } : null,
  });
});

/** /m/<code>: the app shell with WhatsApp/Facebook preview tags. Counts a view. */
export async function sharedMemePage(c: Context<App>) {
  const shell = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  const m = await find(c, c.req.param("code") ?? "");
  if (!m) return new Response(shell.body, { status: 404, headers: shell.headers });

  c.executionCtx.waitUntil(
    c.env.DB.prepare("update shared_memes set views = views + 1, last_viewed_at = unixepoch() where code = ?").bind(m.code).run(),
  );

  const name = m.title_he || m.title_en;
  const title = "מם מהמחולל של הפלאפל";
  const desc = name ? `נוצר מהתבנית "${name}". צרו מם משלכם, בחינם.` : "צרו מם משלכם בעברית, בחינם, ישר מהטלפון.";
  // Older links may have no preview copy; the full image is a fine fallback.
  const ogObj = await c.env.MEDIA.head(ogKey(m.image_key));
  const image = publicUrl(c, ogObj ? ogKey(m.image_key) : m.image_key);
  const scale = ogObj ? Math.min(1, 1200 / m.width) : 1;
  const url = new URL(`/m/${m.code}`, c.req.url).toString();
  const tags = [
    `<meta name="robots" content="noindex">`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="מחולל הממים של הפלאפל">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    `<meta property="og:image" content="${esc(image)}">`,
    `<meta property="og:image:type" content="image/jpeg">`,
    `<meta property="og:image:width" content="${Math.round(m.width * scale)}">`,
    `<meta property="og:image:height" content="${Math.round(m.height * scale)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join("");

  const res = new HTMLRewriter()
    .on("meta[data-default]", { element: (el) => void el.remove() })
    .on("title", { element: (el) => void el.setInnerContent(`${title} · מחולל הממים של הפלאפל`) })
    .on("head", { element: (el) => void el.append(tags, { html: true }) })
    .transform(shell);
  const headers = new Headers(res.headers);
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, { status: 200, headers });
}
