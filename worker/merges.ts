// Duplicate templates: find look-alike pairs by image hash, and merge one template into another.
// A merge never deletes anything: the merged template is hidden, its names become search words of the
// one that stays, its usage counts move over, and its old links (/t/<slug>, favourites, old
// generator.php links) lead to the one that stays. The list of merges is kept in the settings table.
import { Hono } from "hono";
import type { App, Env } from "./index";
import { mediaBase } from "./index";
import { audit, cleanUrl } from "./lib";

export type Merge = { from: number; slug: string; into: number; at: number };

const MERGES = "template_merges";
const DISMISSED = "duplicate_dismissed";

async function getSetting<T>(env: Env, key: string, fallback: T): Promise<T> {
  const row = await env.DB.prepare("select value from settings where key = ?").bind(key).first<{ value: string }>();
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}
const putSetting = (env: Env, key: string, value: unknown) =>
  env.DB.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").bind(key, JSON.stringify(value));

export const getMerges = (env: Env) => getSetting<Merge[]>(env, MERGES, []);

/** Where a merged template's links should go now: the slug of the template that stayed, if it is published. */
export async function mergedTarget(env: Env, by: { slug?: string; id?: number }) {
  const m = (await getMerges(env)).find((x) => (by.id !== undefined ? x.from === by.id : x.slug === by.slug));
  if (!m) return null;
  return env.DB.prepare("select id, slug from templates where id = ? and status = 'published'").bind(m.into).first<{ id: number; slug: string }>();
}

/** Called when an admin publishes a template again: it is no longer merged. */
export async function forgetMerge(env: Env, id: number) {
  const list = await getMerges(env);
  if (list.some((m) => m.from === id)) await putSetting(env, MERGES, list.filter((m) => m.from !== id)).run();
}

// 64-bit dHash as two 32-bit halves, so comparing all ~2,300 templates with each other stays fast.
const halves = (h: string) => [parseInt(h.slice(0, 8), 16) | 0, parseInt(h.slice(8), 16) | 0] as const;
const pop = (x: number) => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
};
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

type Row = {
  id: number; slug: string; he: string | null; en: string | null; key: string; w: number; h: number; phash: string;
  featured: number; origin: string; desc: string | null; info: string | null; created: number; opens: number; downloads: number; shares: number; lastUsed: number | null;
};

export const mergeRoutes = new Hono<App>();

/** Groups of look-alike published templates. `max` = how many of the 64 hash bits may differ. */
mergeRoutes.get("/", async (c) => {
  const max = Math.max(0, Math.min(12, Number(c.req.query("max") ?? 4) || 0));
  const { results } = await c.env.DB.prepare(
    `select t.id, t.slug, t.title_he as he, t.title_en as en, t.image_key as key, t.width as w, t.height as h, t.phash,
            t.is_featured as featured, t.origin, t.description_he as desc, t.info_url as info, t.created_at as created,
            coalesce(s.opens_total, 0) as opens, coalesce(s.downloads_total, 0) as downloads, coalesce(s.shares_total, 0) as shares,
            s.last_used_at as lastUsed
     from templates t left join template_stats s on s.template_id = t.id
     where t.status = 'published' and t.phash is not null`,
  ).all<Row>();
  const rows = results.filter((r) => /^[0-9a-f]{16}$/.test(r.phash));
  const dismissed = new Set(await getSetting<string[]>(c.env, DISMISSED, []));

  const hs = rows.map((r) => halves(r.phash));
  const parent = rows.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const pairs: [number, number, number][] = [];
  let hidden = 0;
  for (let i = 0; i < rows.length; i++) {
    const [a0, a1] = hs[i];
    for (let j = i + 1; j < rows.length; j++) {
      const d = pop(a0 ^ hs[j][0]) + pop(a1 ^ hs[j][1]);
      if (d > max) continue;
      if (dismissed.has(pairKey(rows[i].id, rows[j].id))) {
        hidden++;
        continue;
      }
      pairs.push([i, j, d]);
      parent[find(i)] = find(j);
    }
  }

  const groups = new Map<number, { members: Set<number>; pairs: [number, number, number][] }>();
  for (const [i, j, d] of pairs) {
    const root = find(i);
    const g = groups.get(root) ?? { members: new Set(), pairs: [] };
    g.members.add(i).add(j);
    g.pairs.push([rows[i].id, rows[j].id, d]);
    groups.set(root, g);
  }
  const out = [...groups.values()]
    .map((g) => ({
      best: Math.min(...g.pairs.map((p) => p[2])),
      pairs: g.pairs,
      templates: [...g.members].map((i) => {
        const { phash: _p, ...r } = rows[i];
        return r;
      }),
    }))
    .sort((a, b) => a.best - b.best || b.templates.length - a.templates.length);

  return c.json({ mediaBase: mediaBase(c.env, c.req.url), max, groups: out, dismissedHidden: hidden });
});

/** "These are not the same": hide these pairs from the list from now on. */
mergeRoutes.post("/dismiss", async (c) => {
  const { pairs } = await c.req.json<{ pairs: [number, number][] }>();
  const list = (pairs ?? []).filter((p) => Array.isArray(p) && Number.isInteger(p[0]) && Number.isInteger(p[1])).slice(0, 500);
  if (!list.length) return c.json({ error: "bad_request" }, 400);
  const set = new Set(await getSetting<string[]>(c.env, DISMISSED, []));
  for (const [a, b] of list) set.add(pairKey(a, b));
  await putSetting(c.env, DISMISSED, [...set]).run();
  await audit(c, "dismiss_duplicates", "template", null, { pairs: list });
  return c.json({ ok: true });
});

type Tpl = {
  id: number; slug: string; status: string; title_he: string | null; title_en: string | null; description_he: string | null;
  info_url: string | null; is_featured: number; image_key: string;
};

type Fields = { titleHe?: string | null; titleEn?: string | null; desc?: string | null; info?: string | null };

/** Merge `drop` templates into `keep`. `fields`: name, description or link chosen for the kept template (e.g. copied from a dropped one). */
mergeRoutes.post("/merge", async (c) => {
  const body = await c.req.json<{ keep: number; drop: number[]; fields?: Fields }>();
  const keepId = Number(body.keep);
  const dropIds = [...new Set((body.drop ?? []).filter(Number.isInteger))].filter((id) => id !== keepId).slice(0, 50);
  if (!Number.isInteger(keepId) || !dropIds.length) return c.json({ error: "bad_request" }, 400);

  const get = (id: number) => c.env.DB.prepare("select * from templates where id = ?").bind(id).first<Tpl>();
  const keep = await get(keepId);
  if (!keep || keep.status !== "published") return c.json({ error: "keep_not_published" }, 400);
  const drops: Tpl[] = [];
  for (const id of dropIds) {
    const t = await get(id);
    if (!t || t.status !== "published" || t.image_key.startsWith("pending/")) return c.json({ error: "drop_not_published" }, 400);
    drops.push(t);
  }

  const db = c.env.DB;
  const norm = (s: string | null) => (s ?? "").trim().toLowerCase();
  const moved: Record<number, unknown> = {};
  const stmts: D1PreparedStatement[] = [db.prepare("insert or ignore into template_stats (template_id) values (?)").bind(keepId)];

  // Chosen details go on first; any name of the kept template that is replaced stays as a search word.
  const f = body.fields ?? {};
  const clip = (v: string | null | undefined, n: number) => (v == null ? null : v.trim().slice(0, n) || null);
  const sets: string[] = [];
  const vals: unknown[] = [];
  const oldNames: string[] = [];
  if (f.titleHe !== undefined) sets.push("title_he = ?"), vals.push(clip(f.titleHe, 120)), oldNames.push(keep.title_he ?? "");
  if (f.titleEn !== undefined) sets.push("title_en = ?"), vals.push(clip(f.titleEn, 120)), oldNames.push(keep.title_en ?? "");
  if (f.desc !== undefined) sets.push("description_he = ?"), vals.push(clip(f.desc, 400));
  if (f.info !== undefined) sets.push("info_url = ?"), vals.push(cleanUrl(clip(f.info, 500)));
  if (sets.length) stmts.push(db.prepare(`update templates set ${sets.join(", ")}, updated_at = unixepoch() where id = ?`).bind(...vals, keepId));
  const newHe = f.titleHe !== undefined ? clip(f.titleHe, 120) : keep.title_he;
  const newEn = f.titleEn !== undefined ? clip(f.titleEn, 120) : keep.title_en;
  const keepNames = new Set([norm(newHe), norm(newEn)]);
  for (const name of oldNames) {
    const n = name.trim().slice(0, 60);
    if (n && !keepNames.has(norm(n))) {
      stmts.push(db.prepare("insert or ignore into template_aliases (template_id, alias) values (?, ?)").bind(keepId, n));
      keepNames.add(norm(n));
    }
  }

  for (const d of drops) {
    moved[d.id] = await db.prepare("select opens_total, downloads_total, shares_total, last_used_at from template_stats where template_id = ?").bind(d.id).first();
    // Its names and search words become search words of the template that stays.
    for (const name of [d.title_he, d.title_en]) {
      const n = name?.trim().slice(0, 60);
      if (n && !keepNames.has(norm(n))) stmts.push(db.prepare("insert or ignore into template_aliases (template_id, alias) values (?, ?)").bind(keepId, n));
    }
    stmts.push(
      db.prepare("insert or ignore into template_aliases (template_id, alias) select ?, alias from template_aliases where template_id = ?").bind(keepId, d.id),
      db.prepare("insert or ignore into template_tags (template_id, tag_id) select ?, tag_id from template_tags where template_id = ?").bind(keepId, d.id),
      // Fill in what the kept template is missing.
      db.prepare(
        `update templates set title_he = coalesce(title_he, ?), title_en = coalesce(title_en, ?), description_he = coalesce(description_he, ?),
                info_url = coalesce(info_url, ?), is_featured = max(is_featured, ?), updated_at = unixepoch() where id = ?`,
      ).bind(d.title_he, d.title_en, d.description_he, d.info_url, d.is_featured, keepId),
      // Usage counts move over.
      db.prepare(
        `update template_stats set
           opens_total = opens_total + coalesce((select opens_total from template_stats where template_id = ?1), 0),
           downloads_total = downloads_total + coalesce((select downloads_total from template_stats where template_id = ?1), 0),
           shares_total = shares_total + coalesce((select shares_total from template_stats where template_id = ?1), 0),
           last_used_at = nullif(max(coalesce(last_used_at, 0), coalesce((select last_used_at from template_stats where template_id = ?1), 0)), 0)
         where template_id = ?2`,
      ).bind(d.id, keepId),
      db.prepare("update template_stats set opens_total = 0, downloads_total = 0, shares_total = 0 where template_id = ?").bind(d.id),
      db.prepare(
        `insert into usage_daily (day, template_id, opens, downloads, shares)
           select day, ?1, opens, downloads, shares from usage_daily where template_id = ?2 and true
         on conflict(day, template_id) do update set opens = opens + excluded.opens, downloads = downloads + excluded.downloads, shares = shares + excluded.shares`,
      ).bind(keepId, d.id),
      db.prepare("delete from usage_daily where template_id = ?").bind(d.id),
      db.prepare("update shared_memes set template_id = ? where template_id = ?").bind(keepId, d.id),
      db.prepare("update templates set status = 'hidden', is_featured = 0, updated_at = unixepoch() where id = ?").bind(d.id),
    );
  }

  // Old links lead to the template that stays, also links to templates merged into a dropped one earlier.
  const now = Math.floor(Date.now() / 1000);
  const dropSet = new Set(dropIds);
  const merges = (await getMerges(c.env))
    .filter((m) => !dropSet.has(m.from) && m.from !== keepId)
    .map((m) => (dropSet.has(m.into) ? { ...m, into: keepId } : m));
  for (const d of drops) merges.push({ from: d.id, slug: d.slug, into: keepId, at: now });
  stmts.push(putSetting(c.env, MERGES, merges));

  await db.batch(stmts);
  await audit(c, "merge", "template", keepId, {
    keep: keepId, drop: dropIds, slugs: drops.map((d) => d.slug), stats: moved, fields: sets.length ? f : undefined,
    before: sets.length ? { titleHe: keep.title_he, titleEn: keep.title_en, desc: keep.description_he, info: keep.info_url } : undefined,
  });
  return c.json({ ok: true });
});
