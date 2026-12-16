#!/usr/bin/env node
// Fills the LOCAL dev database and buckets, so `npm run dev` shows real content.
// Start the dev server first (npm run dev), then in a second terminal:
//
//   npm run db:seed:local                      # schema + the migrated catalog from legacy-out/ (if you ran legacy:convert)
//   npm run db:seed:local -- --limit 200       # only the 200 most used templates (faster)
//   npm run db:seed:local -- --demo            # schema + a few sample templates, no legacy-out needed
//   npm run db:seed:local -- --font <file>     # also put a licensed font file into the local private bucket
//
// It talks to the dev server's Local Explorer API, so nothing here touches the real Cloudflare account.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173" },
    legacy: { type: "string", default: "legacy-out" },
    limit: { type: "string" },
    demo: { type: "boolean", default: false },
    font: { type: "string" },
  },
});
const API = `${args.url.replace(/\/$/, "")}/cdn-cgi/local/explorer/api`;

async function call(p, init) {
  let r;
  try {
    r = await fetch(API + p, init);
  } catch {
    console.error(`Can't reach ${args.url}. Start the dev server first: npm run dev`);
    process.exit(1);
  }
  const body = await r.json().catch(() => ({}));
  if (!r.ok || body.success === false) throw new Error(`${p}: ${r.status} ${JSON.stringify(body.errors ?? body).slice(0, 400)}`);
  return body.result;
}

const dbs = await call("/d1/database");
const db = dbs.find((d) => d.name === "DB") ?? dbs[0];
const sql = (statements) =>
  call(`/d1/database/${db.uuid}/raw`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ batch: statements.map((s) => ({ sql: s })) }),
  });
const put = (bucket, key, file, type) =>
  call(`/r2/buckets/${bucket}/objects/${encodeURIComponent(key)}`, {
    method: "PUT",
    headers: { "Content-Type": type },
    body: fs.readFileSync(file),
  });

// 1. Schema
await sql(["CREATE TABLE IF NOT EXISTS _local_migrations (name TEXT PRIMARY KEY)"]);
const done = new Set((await sql(["SELECT name FROM _local_migrations"]))[0].results.rows.map((r) => r[0]));
for (const f of fs.readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort()) {
  if (done.has(f)) continue;
  const parts = fs.readFileSync(path.join("migrations", f), "utf8").split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean);
  await sql([...parts, `INSERT INTO _local_migrations (name) VALUES ('${f}')`]);
  console.log(`Applied ${f}`);
}

// 2. Content
const legacy = path.resolve(args.legacy);
if (!args.demo && fs.existsSync(path.join(legacy, "seed.sql"))) {
  const limit = args.limit ? Number(args.limit) : Infinity;
  // seed.sql is a list of multi-row INSERT statements separated by blank lines.
  const statements = fs
    .readFileSync(path.join(legacy, "seed.sql"), "utf8")
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter((s) => /^INSERT/i.test(s));
  for (let i = 0; i < statements.length; i += 10) await sql(statements.slice(i, i + 10));
  console.log(`Loaded seed.sql (${statements.length} statements)`);

  const manifest = JSON.parse(fs.readFileSync(path.join(legacy, "manifest.json"), "utf8"));
  let keys = manifest.media;
  if (Number.isFinite(limit)) {
    const top = (await sql([`SELECT t.id FROM templates t LEFT JOIN template_stats s ON s.template_id = t.id ORDER BY s.opens_total DESC LIMIT ${limit}`]))[0].results.rows.map((r) => r[0]);
    const keep = new Set(top.map(String));
    keys = keys.filter((k) => !k.startsWith("templates/") || keep.has(k.split("/")[1]));
    await sql([`UPDATE templates SET status = 'hidden' WHERE id NOT IN (${top.join(",") || 0})`]);
  }
  let n = 0;
  for (const key of keys) {
    await put("falafel-memes-media", key, path.join(legacy, "media", key), "image/webp");
    if (++n % 200 === 0) console.log(`  ${n}/${keys.length} images`);
  }
  console.log(`Uploaded ${n} images`);
  for (const key of manifest.private.filter((k) => k.startsWith("fonts/"))) {
    await put("falafel-memes-private", key, path.join(legacy, "private", key), "font/woff2");
    console.log(`Uploaded private ${key}`);
  }
} else {
  // Demo: the sample thumbnails from the design preview.
  const dir = "src/pages/preview-assets";
  const demo = [
    [48, "success-kid", "ילד הצלחה", "Success Kid", "intl"],
    [3, "ancient-aliens", "חייזרים עתיקים", "Ancient Aliens", "intl"],
    [8, "bad-luck-brian", "בריאן חסר המזל", "Bad Luck Brian", "intl"],
    [28, "matrix-morpheus", "מטריקס מורפיאוס / מה אם הייתי אומר לך", "Matrix Morpheus", "intl"],
    [19, "futurama-fry", "פריי לא בטוח", "Futurama Fry", "intl"],
    [55, "condescending-wonka", "וונקה מתנשא", "Condescending Wonka", "intl"],
    [39, "philosoraptor", "פילוסורפטור", "Philosoraptor", "il"],
    [20, "good-guy-greg", "גרג בחור טוב", "Good Guy Greg", "il"],
  ];
  // Same image hash as the migration, so the duplicate warning in the admin panel can be tried locally.
  const { default: sharp } = await import("sharp");
  const dhash = async (file) => {
    const px = await sharp(file).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
    let bits = 0n;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
    return bits.toString(16).padStart(16, "0");
  };
  const rows = [];
  for (const [id, slug, he, en, origin] of demo) {
    const file = path.join(dir, `t${id}.webp`);
    const { width, height } = await sharp(file).metadata();
    rows.push(
      `(${id},'${slug}','${he.replace(/'/g, "''")}','${en}',NULL,'https://knowyourmeme.com/','${origin}','published',0,'templates/${id}/full.webp',${width},${height},'${await dhash(file)}',${id},unixepoch(),unixepoch(),unixepoch())`,
    );
  }
  await sql([
    `INSERT OR REPLACE INTO templates (id,slug,title_he,title_en,description_he,info_url,origin,status,is_featured,image_key,width,height,phash,legacy_id,created_at,updated_at,published_at) VALUES ${rows.join(",")}`,
    `INSERT OR REPLACE INTO template_stats (template_id, opens_total) VALUES ${demo.map(([id], i) => `(${id},${1000 - i * 100})`).join(",")}`,
    `INSERT INTO fonts (source,family,label_he,weights,supports_hebrew,file_key,credit_name,credit_url,is_default,is_pinned,sort_order,is_active) VALUES
      ('google','Alef','אלף','[400,700]',1,NULL,'הגילדה','https://fonts.google.com/specimen/Alef',0,1,1,1),
      ('google','Noto Sans Hebrew','נוטו סנס','[400,700]',1,NULL,'Google','https://fonts.google.com/noto/specimen/Noto+Sans+Hebrew',0,1,2,1),
      ('google','Open Sans','אופן סאנס','[300,400,700,800]',1,NULL,'Google','https://fonts.google.com/specimen/Open+Sans',0,1,3,1)
      ON CONFLICT(family) DO NOTHING`,
  ]);
  for (const [id] of demo) {
    await put("falafel-memes-media", `templates/${id}/full.webp`, path.join(dir, `t${id}.webp`), "image/webp");
    await put("falafel-memes-media", `templates/${id}/thumb.webp`, path.join(dir, `t${id}.webp`), "image/webp");
  }
  console.log(`Loaded ${demo.length} demo templates`);
}

// 3. Optional licensed font for local testing (never commit font files).
if (args.font) {
  await put("falafel-memes-private", "fonts/impacta-700.woff2", path.resolve(args.font), "font/woff2");
  await sql([
    `INSERT INTO fonts (source,family,label_he,weights,supports_hebrew,file_key,credit_name,credit_url,is_default,is_pinned,sort_order,is_active)
     VALUES ('licensed','Impacta','אימפקטה','[700]',1,'private/fonts/impacta-700.woff2','עודד עזר','https://www.hebrewtypography.com/',1,1,0,1)
     ON CONFLICT(family) DO NOTHING`,
  ]);
  console.log("Uploaded the licensed font to the local private bucket");
}
console.log("Done. Open the dev server in the browser.");
