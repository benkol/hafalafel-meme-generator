// Admin API, behind Cloudflare Access (see access.ts). Every change is written to audit_log.
import { Hono, type Context } from "hono";
import type { App } from "./index";
import { mediaBase } from "./index";
import { requireAdmin } from "./access";
import { invalidateSnapshots } from "./snapshot";
import { forgetMerge, getMerges, mergeRoutes } from "./merges";
import { audit, cleanUrl, findDuplicates, imageFrom, int, PUBLIC_CACHE, str, thumbKey, uniqueSlug } from "./lib";

export const adminRoutes = new Hono<App>();
adminRoutes.use("*", requireAdmin);
// No caching anywhere for admin responses.
adminRoutes.use("*", async (c, next) => {
  await next();
  c.header("Cache-Control", "private, no-store");
  // Any successful change may touch the public catalog, stickers or fonts: rebuild their cached copies.
  if (c.req.method !== "GET" && c.res.ok) c.executionCtx.waitUntil(invalidateSnapshots(c.env, c.req.url));
});

const version = () => Date.now().toString(36);
type Img = { buf: ArrayBuffer; type: string };
const putPublic = (c: Context<App>, key: string, img: Img) =>
  c.env.MEDIA.put(key, img.buf, { httpMetadata: { contentType: img.type, cacheControl: PUBLIC_CACHE } });
const STATUSES = ["published", "hidden", "pending", "rejected"] as const;

type TemplateRow = {
  id: number; slug: string; title_he: string | null; title_en: string | null; description_he: string | null; info_url: string | null;
  origin: "il" | "intl"; status: (typeof STATUSES)[number]; is_featured: number; image_key: string; width: number; height: number; phash: string | null;
  created_at: number; published_at: number | null;
};

adminRoutes.route("/duplicates", mergeRoutes);

adminRoutes.get("/me", (c) => c.json({ email: c.get("adminEmail"), mediaBase: mediaBase(c.env, c.req.url) }));

// Images that aren't public yet (pending suggestions) are shown to admins through here.
adminRoutes.get("/image", async (c) => {
  const key = c.req.query("key") ?? "";
  if (!/^pending\/(templates\/\d+\/(full|thumb)|stickers\/\d+)\.webp$/.test(key)) return c.notFound();
  const obj = await c.env.PRIVATE.get(key);
  if (!obj) return c.notFound();
  return new Response(obj.body, { headers: { "Content-Type": obj.httpMetadata?.contentType ?? "image/webp", "Cache-Control": "private, no-store" } });
});

// ---------------- Templates ----------------

adminRoutes.get("/templates", async (c) => {
  const { results } = await c.env.DB.prepare(
    `select t.id, t.slug, t.title_he as he, t.title_en as en, t.origin, t.status, t.is_featured as featured, t.image_key as key,
            t.width as w, t.height as h, t.description_he is not null as hasDesc, t.created_at as created,
            coalesce(s.opens_total, 0) as opens, coalesce(s.downloads_total, 0) as downloads, s.last_used_at as lastUsed
     from templates t left join template_stats s on s.template_id = t.id
     where t.status != 'rejected' order by t.id desc`,
  ).all();
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), templates: results });
});

adminRoutes.get("/templates/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ?").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const aliases = await c.env.DB.prepare("select alias from template_aliases where template_id = ?").bind(id).all<{ alias: string }>();
  const stats = await c.env.DB.prepare("select * from template_stats where template_id = ?").bind(id).first();
  const submission = await c.env.DB.prepare("select submitter_name, submitter_email, note, created_at from submissions where kind = 'template' and entity_id = ? order by id desc").bind(id).first();
  const merged = t.status === "hidden" ? (await getMerges(c.env)).find((m) => m.from === id) : undefined;
  return c.json({
    template: t, aliases: aliases.results.map((a) => a.alias), stats, submission, duplicates: await findDuplicates(c.env, t.phash, id),
    mergedInto: merged?.into ?? null,
  });
});

type TemplateFields = {
  titleHe?: string | null; titleEn?: string | null; desc?: string | null; info?: string | null; origin?: "il" | "intl";
  status?: "published" | "hidden"; featured?: boolean; slug?: string; aliases?: string[];
};

async function applyFields(c: Context<App>, id: number, f: TemplateFields, current: TemplateRow) {
  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown) => (sets.push(`${col} = ?`), vals.push(v));
  const clip = (v: string | null | undefined, n: number) => (v == null ? null : v.trim().slice(0, n) || null);
  if (f.titleHe !== undefined) set("title_he", clip(f.titleHe, 120));
  if (f.titleEn !== undefined) set("title_en", clip(f.titleEn, 120));
  if (f.desc !== undefined) set("description_he", clip(f.desc, 400));
  if (f.info !== undefined) set("info_url", cleanUrl(clip(f.info, 500)));
  if (f.origin === "il" || f.origin === "intl") set("origin", f.origin);
  if (f.featured !== undefined) set("is_featured", f.featured ? 1 : 0);
  if ((f.status === "published" || f.status === "hidden") && !current.image_key.startsWith("pending/")) {
    set("status", f.status);
    if (f.status === "published" && !current.published_at) sets.push("published_at = unixepoch()");
  }
  if (f.slug !== undefined && f.slug !== current.slug) set("slug", await uniqueSlug(c.env, f.slug, id, id));
  const stmts = [];
  if (sets.length) stmts.push(c.env.DB.prepare(`update templates set ${sets.join(", ")}, updated_at = unixepoch() where id = ?`).bind(...vals, id));
  if (f.aliases) {
    const list = [...new Set(f.aliases.map((a) => a.trim().slice(0, 60)).filter(Boolean))].slice(0, 40);
    stmts.push(c.env.DB.prepare("delete from template_aliases where template_id = ?").bind(id));
    for (const a of list) stmts.push(c.env.DB.prepare("insert into template_aliases (template_id, alias) values (?, ?)").bind(id, a));
  }
  if (stmts.length) await c.env.DB.batch(stmts);
}

adminRoutes.patch("/templates/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ?").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const f = await c.req.json<TemplateFields>();
  await applyFields(c, id, f, t);
  if (f.status === "published") await forgetMerge(c.env, id);
  await audit(c, "update", "template", id, f);
  return c.json({ ok: true });
});

/** New template uploaded by an admin: published right away. */
adminRoutes.post("/templates", async (c) => {
  const form = await c.req.formData();
  const full = await imageFrom(form, "full", 4_000_000);
  const thumb = await imageFrom(form, "thumb", 500_000);
  const w = int(form, "w"), h = int(form, "h");
  const fields = JSON.parse(str(form, "fields", 10_000) ?? "{}") as TemplateFields;
  if (!full || !thumb || !w || !h || (!fields.titleHe && !fields.titleEn)) return c.json({ error: "missing_fields" }, 400);
  const temp = `new-${crypto.randomUUID().slice(0, 12)}`;
  const phash = str(form, "phash", 16);
  const row = await c.env.DB.prepare(
    "insert into templates (slug, status, image_key, width, height, phash, published_at) values (?, 'published', ?, ?, ?, ?, unixepoch()) returning *",
  )
    .bind(temp, temp, w, h, phash && /^[0-9a-f]{16}$/.test(phash) ? phash : null)
    .first<TemplateRow>();
  const id = row!.id;
  const key = `templates/${id}/full-${version()}.webp`;
  await Promise.all([putPublic(c, key, full), putPublic(c, thumbKey(key), thumb)]);
  const slug = await uniqueSlug(c.env, fields.slug || fields.titleEn || "", id);
  await c.env.DB.batch([
    c.env.DB.prepare("update templates set image_key = ?, slug = ? where id = ?").bind(key, slug, id),
    c.env.DB.prepare("insert or ignore into template_stats (template_id) values (?)").bind(id),
  ]);
  await applyFields(c, id, { ...fields, slug: undefined, status: undefined }, { ...row!, slug });
  await audit(c, "create", "template", id, fields);
  return c.json({ ok: true, id, slug });
});

/** Replace a template's image. New keys each time, so cached old images never show. */
adminRoutes.put("/templates/:id/image", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ?").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const form = await c.req.formData();
  const full = await imageFrom(form, "full", 4_000_000);
  const thumb = await imageFrom(form, "thumb", 500_000);
  const w = int(form, "w"), h = int(form, "h");
  if (!full || !thumb || !w || !h) return c.json({ error: "missing_fields" }, 400);
  const pending = t.image_key.startsWith("pending/");
  const key = pending ? t.image_key : `templates/${id}/full-${version()}.webp`;
  if (pending) {
    await Promise.all([
      c.env.PRIVATE.put(key, full.buf, { httpMetadata: { contentType: full.type } }),
      c.env.PRIVATE.put(thumbKey(key), thumb.buf, { httpMetadata: { contentType: thumb.type } }),
    ]);
  } else {
    await Promise.all([putPublic(c, key, full), putPublic(c, thumbKey(key), thumb)]);
    await c.env.MEDIA.delete([t.image_key, thumbKey(t.image_key)]);
  }
  const phash = str(form, "phash", 16);
  await c.env.DB.prepare("update templates set image_key = ?, width = ?, height = ?, phash = ?, updated_at = unixepoch() where id = ?")
    .bind(key, w, h, phash && /^[0-9a-f]{16}$/.test(phash) ? phash : t.phash, id)
    .run();
  await audit(c, "replace_image", "template", id, { from: t.image_key, to: key });
  return c.json({ ok: true, key });
});

adminRoutes.delete("/templates/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ?").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const bucket = t.image_key.startsWith("pending/") ? c.env.PRIVATE : c.env.MEDIA;
  await bucket.delete([t.image_key, thumbKey(t.image_key)]);
  await c.env.DB.prepare("delete from templates where id = ?").bind(id).run();
  await audit(c, "delete", "template", id, { slug: t.slug, he: t.title_he, en: t.title_en });
  return c.json({ ok: true });
});

adminRoutes.post("/templates/bulk", async (c) => {
  const { ids, action, origin } = await c.req.json<{ ids: number[]; action: "hide" | "publish" | "origin" | "feature" | "unfeature"; origin?: "il" | "intl" }>();
  const list = (ids ?? []).filter(Number.isInteger).slice(0, 1000);
  if (!list.length) return c.json({ error: "bad_request" }, 400);
  const q = list.map(() => "?").join(",");
  const notPending = "and image_key not like 'pending/%'";
  const sql =
    action === "hide" ? `update templates set status = 'hidden', updated_at = unixepoch() where id in (${q}) ${notPending}`
    : action === "publish" ? `update templates set status = 'published', published_at = coalesce(published_at, unixepoch()), updated_at = unixepoch() where id in (${q}) ${notPending}`
    : action === "feature" || action === "unfeature" ? `update templates set is_featured = ${action === "feature" ? 1 : 0}, updated_at = unixepoch() where id in (${q})`
    : action === "origin" && (origin === "il" || origin === "intl") ? `update templates set origin = '${origin}', updated_at = unixepoch() where id in (${q})`
    : null;
  if (!sql) return c.json({ error: "bad_request" }, 400);
  await c.env.DB.prepare(sql).bind(...list).run();
  if (action === "publish") for (const id of list) await forgetMerge(c.env, id);
  await audit(c, `bulk_${action}`, "template", null, { ids: list, origin });
  return c.json({ ok: true });
});

// ---------------- Moderation queue ----------------

adminRoutes.get("/queue", async (c) => {
  const tpl = await c.env.DB.prepare(
    `select t.*, s.submitter_name, s.submitter_email, s.note, s.created_at as submitted_at
     from templates t left join submissions s on s.kind = 'template' and s.entity_id = t.id
     where t.status = 'pending' order by t.id`,
  ).all<TemplateRow & { submitter_name: string | null; submitter_email: string | null; note: string | null; submitted_at: number | null }>();
  const templates = [];
  for (const t of tpl.results) templates.push({ ...t, duplicates: await findDuplicates(c.env, t.phash, t.id) });
  const stk = await c.env.DB.prepare(
    `select st.*, s.submitter_name, s.note, s.created_at as submitted_at
     from stickers st left join submissions s on s.kind = 'sticker' and s.entity_id = st.id
     where st.status = 'pending' order by st.id`,
  ).all();
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), templates, stickers: stk.results });
});

async function moveToPublic(c: Context<App>, from: string, to: string) {
  const obj = await c.env.PRIVATE.get(from);
  if (!obj) throw new Error(`missing ${from}`);
  await putPublic(c, to, { buf: await obj.arrayBuffer(), type: obj.httpMetadata?.contentType ?? "image/webp" });
  await c.env.PRIVATE.delete(from);
}

const review = (c: Context<App>, kind: "template" | "sticker", id: number, reason: string | null) =>
  c.env.DB.prepare("update submissions set reviewed_by = ?, reviewed_at = unixepoch(), decision_reason = ? where kind = ? and entity_id = ? and reviewed_at is null")
    .bind(c.get("adminEmail") ?? null, reason, kind, id)
    .run();

adminRoutes.post("/queue/template/:id/approve", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ? and status = 'pending'").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const f = await c.req.json<TemplateFields>().catch(() => ({}) as TemplateFields);
  await applyFields(c, id, { ...f, status: undefined, slug: undefined }, t);
  const fresh = (await c.env.DB.prepare("select * from templates where id = ?").bind(id).first<TemplateRow>())!;
  const key = `templates/${id}/full-${version()}.webp`;
  if (t.image_key.startsWith("pending/")) {
    await moveToPublic(c, t.image_key, key);
    await moveToPublic(c, thumbKey(t.image_key), thumbKey(key));
  }
  const slug = await uniqueSlug(c.env, f.slug || fresh.title_en || "", id, id);
  await c.env.DB.batch([
    c.env.DB.prepare("update templates set status = 'published', image_key = ?, slug = ?, published_at = unixepoch(), updated_at = unixepoch() where id = ?").bind(
      t.image_key.startsWith("pending/") ? key : t.image_key, slug, id,
    ),
    c.env.DB.prepare("insert or ignore into template_stats (template_id) values (?)").bind(id),
  ]);
  await review(c, "template", id, null);
  await audit(c, "approve", "template", id, f);
  return c.json({ ok: true, slug });
});

adminRoutes.post("/queue/template/:id/reject", async (c) => {
  const id = Number(c.req.param("id"));
  const t = await c.env.DB.prepare("select * from templates where id = ? and status = 'pending'").bind(id).first<TemplateRow>();
  if (!t) return c.notFound();
  const { reason } = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  if (t.image_key.startsWith("pending/")) await c.env.PRIVATE.delete([t.image_key, thumbKey(t.image_key)]);
  await c.env.DB.prepare("update templates set status = 'rejected', updated_at = unixepoch() where id = ?").bind(id).run();
  await review(c, "template", id, reason?.slice(0, 300) ?? null);
  await audit(c, "reject", "template", id, { reason });
  return c.json({ ok: true });
});

adminRoutes.post("/queue/sticker/:id/approve", async (c) => {
  const id = Number(c.req.param("id"));
  const s = await c.env.DB.prepare("select * from stickers where id = ? and status = 'pending'").bind(id).first<{ image_key: string }>();
  if (!s) return c.notFound();
  const f = await c.req.json<{ name?: string; category?: string }>().catch(() => ({}) as { name?: string; category?: string });
  const key = `stickers/${id}-${version()}.webp`;
  await moveToPublic(c, s.image_key, key);
  const max = await c.env.DB.prepare("select coalesce(max(sort_order), 0) as m from stickers where status = 'published'").first<{ m: number }>();
  await c.env.DB.prepare(
    "update stickers set status = 'published', image_key = ?, sort_order = ?, name_he = coalesce(?, name_he), category = coalesce(?, category) where id = ?",
  )
    .bind(key, (max?.m ?? 0) + 1, f.name?.trim() || null, f.category?.trim() || null, id)
    .run();
  await review(c, "sticker", id, null);
  await audit(c, "approve", "sticker", id, f);
  return c.json({ ok: true });
});

adminRoutes.post("/queue/sticker/:id/reject", async (c) => {
  const id = Number(c.req.param("id"));
  const s = await c.env.DB.prepare("select * from stickers where id = ? and status = 'pending'").bind(id).first<{ image_key: string }>();
  if (!s) return c.notFound();
  const { reason } = await c.req.json<{ reason?: string }>().catch(() => ({ reason: undefined }));
  await c.env.PRIVATE.delete(s.image_key);
  await c.env.DB.prepare("update stickers set status = 'rejected' where id = ?").bind(id).run();
  await review(c, "sticker", id, reason?.slice(0, 300) ?? null);
  await audit(c, "reject", "sticker", id, { reason });
  return c.json({ ok: true });
});

// ---------------- Stickers ----------------

adminRoutes.get("/stickers", async (c) => {
  const { results } = await c.env.DB.prepare(
    "select id, name_he as name, category, status, image_key as key, width as w, height as h, sort_order as sort, uses_total as uses from stickers where status in ('published', 'hidden') order by sort_order, id",
  ).all();
  return c.json({ mediaBase: mediaBase(c.env, c.req.url), stickers: results });
});

adminRoutes.post("/stickers", async (c) => {
  const form = await c.req.formData();
  const img = await imageFrom(form, "file", 2_000_000);
  const w = int(form, "w"), h = int(form, "h");
  if (!img || !w || !h) return c.json({ error: "missing_fields" }, 400);
  const max = await c.env.DB.prepare("select coalesce(max(sort_order), 0) as m from stickers where status = 'published'").first<{ m: number }>();
  const temp = `new-${crypto.randomUUID().slice(0, 12)}`;
  const row = await c.env.DB.prepare("insert into stickers (name_he, category, status, image_key, width, height, sort_order) values (?, ?, 'published', ?, ?, ?, ?) returning id")
    .bind(str(form, "name", 80), str(form, "category", 40), temp, w, h, (max?.m ?? 0) + 1)
    .first<{ id: number }>();
  const id = row!.id;
  const key = `stickers/${id}-${version()}.webp`;
  await putPublic(c, key, img);
  await c.env.DB.prepare("update stickers set image_key = ? where id = ?").bind(key, id).run();
  await audit(c, "create", "sticker", id, { name: str(form, "name", 80) });
  return c.json({ ok: true, id });
});

adminRoutes.patch("/stickers/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const f = await c.req.json<{ name?: string | null; category?: string | null; status?: "published" | "hidden" }>();
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (f.name !== undefined) sets.push("name_he = ?"), vals.push(f.name?.trim().slice(0, 80) || null);
  if (f.category !== undefined) sets.push("category = ?"), vals.push(f.category?.trim().slice(0, 40) || null);
  if (f.status === "published" || f.status === "hidden") sets.push("status = ?"), vals.push(f.status);
  if (!sets.length) return c.json({ ok: true });
  await c.env.DB.prepare(`update stickers set ${sets.join(", ")} where id = ? and status in ('published', 'hidden')`).bind(...vals, id).run();
  await audit(c, "update", "sticker", id, f);
  return c.json({ ok: true });
});

adminRoutes.post("/stickers/order", async (c) => {
  const { ids } = await c.req.json<{ ids: number[] }>();
  const list = (ids ?? []).filter(Number.isInteger).slice(0, 2000);
  await c.env.DB.batch(list.map((id, i) => c.env.DB.prepare("update stickers set sort_order = ? where id = ?").bind(i + 1, id)));
  await audit(c, "reorder", "sticker", null, { ids: list });
  return c.json({ ok: true });
});

adminRoutes.delete("/stickers/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const s = await c.env.DB.prepare("select image_key from stickers where id = ?").bind(id).first<{ image_key: string }>();
  if (!s) return c.notFound();
  await (s.image_key.startsWith("pending/") ? c.env.PRIVATE : c.env.MEDIA).delete(s.image_key);
  await c.env.DB.prepare("delete from stickers where id = ?").bind(id).run();
  await audit(c, "delete", "sticker", id, s);
  return c.json({ ok: true });
});

// ---------------- Fonts ----------------

type FontRow = { id: number; source: "google" | "licensed"; family: string; weights: string; file_key: string | null };

adminRoutes.get("/fonts", async (c) => {
  const { results } = await c.env.DB.prepare(
    "select id, source, family, label_he as label, weights, supports_hebrew as hebrew, file_key is not null as hasFile, credit_name as credit, credit_url as creditUrl, is_default as isDefault, is_pinned as isPinned, sort_order as sort, is_active as isActive from fonts order by sort_order, id",
  ).all<Record<string, unknown> & { weights: string }>();
  return c.json({ fonts: results.map((f) => ({ ...f, weights: JSON.parse(f.weights) })) });
});

/** Pin a Google font to the top of the picker. */
adminRoutes.post("/fonts", async (c) => {
  const f = await c.req.json<{ family: string; label?: string; weights: number[]; hebrew?: boolean; credit?: string; creditUrl?: string }>();
  const family = f.family?.trim().slice(0, 80);
  const weights = (f.weights ?? []).filter((w) => Number.isInteger(w) && w >= 100 && w <= 900);
  if (!family || !weights.length) return c.json({ error: "bad_request" }, 400);
  const max = await c.env.DB.prepare("select coalesce(max(sort_order), 0) as m from fonts").first<{ m: number }>();
  await c.env.DB.prepare(
    `insert into fonts (source, family, label_he, weights, supports_hebrew, credit_name, credit_url, is_pinned, sort_order, is_active)
     values ('google', ?, ?, ?, ?, ?, ?, 1, ?, 1) on conflict(family) do update set is_pinned = 1, is_active = 1`,
  )
    .bind(family, f.label?.trim() || null, JSON.stringify(weights), f.hebrew ? 1 : 0, f.credit?.trim() || null, cleanUrl(f.creditUrl ?? null), (max?.m ?? 0) + 1)
    .run();
  await audit(c, "pin", "font", family, f);
  return c.json({ ok: true });
});

adminRoutes.patch("/fonts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const f = await c.req.json<{ label?: string | null; credit?: string | null; creditUrl?: string | null; isDefault?: boolean; isPinned?: boolean; isActive?: boolean }>();
  const sets: string[] = [];
  const vals: unknown[] = [];
  if (f.label !== undefined) sets.push("label_he = ?"), vals.push(f.label?.trim() || null);
  if (f.credit !== undefined) sets.push("credit_name = ?"), vals.push(f.credit?.trim() || null);
  if (f.creditUrl !== undefined) sets.push("credit_url = ?"), vals.push(cleanUrl(f.creditUrl ?? null));
  if (f.isPinned !== undefined) sets.push("is_pinned = ?"), vals.push(f.isPinned ? 1 : 0);
  if (f.isActive !== undefined) sets.push("is_active = ?"), vals.push(f.isActive ? 1 : 0);
  if (f.isDefault !== undefined) sets.push("is_default = ?"), vals.push(f.isDefault ? 1 : 0);
  const stmts = [];
  if (f.isDefault) stmts.push(c.env.DB.prepare("update fonts set is_default = 0 where id != ?").bind(id));
  if (sets.length) stmts.push(c.env.DB.prepare(`update fonts set ${sets.join(", ")} where id = ?`).bind(...vals, id));
  if (stmts.length) await c.env.DB.batch(stmts);
  await audit(c, "update", "font", id, f);
  return c.json({ ok: true });
});

adminRoutes.post("/fonts/order", async (c) => {
  const { ids } = await c.req.json<{ ids: number[] }>();
  const list = (ids ?? []).filter(Number.isInteger).slice(0, 500);
  await c.env.DB.batch(list.map((id, i) => c.env.DB.prepare("update fonts set sort_order = ? where id = ?").bind(i + 1, id)));
  await audit(c, "reorder", "font", null, { ids: list });
  return c.json({ ok: true });
});

adminRoutes.delete("/fonts/:id", async (c) => {
  const id = Number(c.req.param("id"));
  const f = await c.env.DB.prepare("select * from fonts where id = ?").bind(id).first<FontRow>();
  if (!f) return c.notFound();
  if (f.source === "licensed" && f.file_key) {
    const base = f.file_key.replace(/^private\//, "");
    await c.env.PRIVATE.delete(JSON.parse(f.weights).map((w: number) => base.replace(/-\d+\.woff2$/, `-${w}.woff2`)));
  }
  await c.env.DB.prepare("delete from fonts where id = ?").bind(id).run();
  await audit(c, "delete", "font", id, { family: f.family });
  return c.json({ ok: true });
});

/**
 * Upload or replace a licensed font file (Impacta) for one weight. It goes straight into the PRIVATE
 * bucket and is only ever served through the protected font endpoint. Never commit these files.
 */
adminRoutes.post("/fonts/licensed", async (c) => {
  const form = await c.req.formData();
  const family = str(form, "family", 80);
  const weight = Number(form.get("weight"));
  const file = form.get("file");
  if (!family || !Number.isInteger(weight) || weight < 100 || weight > 900 || !(file instanceof File) || file.size > 3_000_000)
    return c.json({ error: "bad_request" }, 400);
  const buf = await file.arrayBuffer();
  const sig = new TextDecoder().decode(new Uint8Array(buf, 0, 4));
  const ttf = new Uint8Array(buf, 0, 4).join() === "0,1,0,0";
  if (!["wOF2", "wOFF", "OTTO", "true"].includes(sig) && !ttf) return c.json({ error: "not_a_font" }, 400);

  const existing = await c.env.DB.prepare("select * from fonts where lower(family) = lower(?)").bind(family).first<FontRow>();
  if (existing && existing.source !== "licensed") return c.json({ error: "family_is_google" }, 400);
  const slug = family.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "font";
  const objectKey = `fonts/${slug}-${weight}.woff2`;
  await c.env.PRIVATE.put(objectKey, buf, { httpMetadata: { contentType: "font/woff2", cacheControl: "private, no-store" } });
  const fileKey = `private/fonts/${slug}-${weight}.woff2`;
  if (existing) {
    const weights = [...new Set([...JSON.parse(existing.weights), weight])].sort((a, b) => a - b);
    await c.env.DB.prepare("update fonts set weights = ?, file_key = coalesce(file_key, ?), credit_name = coalesce(?, credit_name), credit_url = coalesce(?, credit_url), label_he = coalesce(?, label_he) where id = ?")
      .bind(JSON.stringify(weights), fileKey, str(form, "credit", 120), cleanUrl(str(form, "creditUrl", 300)), str(form, "label", 80), existing.id)
      .run();
  } else {
    const max = await c.env.DB.prepare("select coalesce(max(sort_order), 0) as m from fonts").first<{ m: number }>();
    await c.env.DB.prepare(
      `insert into fonts (source, family, label_he, weights, supports_hebrew, file_key, credit_name, credit_url, is_pinned, sort_order, is_active)
       values ('licensed', ?, ?, ?, 1, ?, ?, ?, 1, ?, 1)`,
    )
      .bind(family, str(form, "label", 80), JSON.stringify([weight]), fileKey, str(form, "credit", 120), cleanUrl(str(form, "creditUrl", 300)), (max?.m ?? 0) + 1)
      .run();
  }
  await audit(c, "upload_file", "font", family, { weight, bytes: buf.byteLength });
  return c.json({ ok: true });
});

// ---------------- Analytics ----------------

// Daily counts for the last 7/30/90 days: visits, template use, and what people search for (and don't find).
adminRoutes.get("/stats", async (c) => {
  const days = [7, 30, 90].includes(Number(c.req.query("days"))) ? Number(c.req.query("days")) : 30;
  const from = new Date(Date.now() - (days - 1) * 86400_000).toISOString().slice(0, 10);
  const db = c.env.DB;
  const [usage, top] = await db.batch([
    db.prepare(
      `select day, sum(opens) as opens, sum(downloads) as downloads, sum(shares) as shares
       from usage_daily where day >= ?1 group by day`,
    ).bind(from),
    db.prepare(
      `select t.id, t.slug, t.title_he as he, t.title_en as en, t.image_key as key,
              sum(u.opens) as opens, sum(u.downloads) as downloads, sum(u.shares) as shares
       from usage_daily u join templates t on t.id = u.template_id
       where u.day >= ?1 group by t.id order by opens desc, downloads desc limit 25`,
    ).bind(from),
  ]);
  // These tables come from migration 0001_analytics; until it runs the page shows usage only.
  let site = { results: [] as unknown[] }, searchDays = { results: [] as unknown[] }, searches = { results: [] as unknown[] }, misses = { results: [] as unknown[] };
  let ready = true;
  try {
    [site, searchDays, searches, misses] = await db.batch([
      db.prepare("select day, visits from site_daily where day >= ?1").bind(from),
      db.prepare("select day, sum(searches) as searches, sum(misses) as misses from search_daily where day >= ?1 group by day").bind(from),
      db.prepare(
        `select q, sum(searches) as n, sum(misses) as misses from search_daily
         where day >= ?1 group by q order by n desc limit 30`,
      ).bind(from),
      db.prepare(
        `select q, sum(misses) as n, max(day) as last from search_daily
         where day >= ?1 group by q having sum(misses) > 0 order by n desc, last desc limit 30`,
      ).bind(from),
    ]);
  } catch {
    ready = false;
  }
  return c.json({
    days, from, ready, mediaBase: mediaBase(c.env, c.req.url),
    usage: usage.results, top: top.results, site: site.results, searchDays: searchDays.results,
    searches: searches.results, misses: misses.results,
  });
});
