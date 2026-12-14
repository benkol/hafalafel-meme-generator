#!/usr/bin/env node
// One-time migration of the old g.hafalafel.com content.
//
// Reads the MySQL dump and the old `files` folder (or files.zip), converts every
// template and sticker image to WebP, and writes everything into an output folder:
//
//   <out>/media/templates/<id>/full.webp     public, max 1600 px
//   <out>/media/templates/<id>/thumb.webp    public, 400 px wide
//   <out>/media/stickers/<id>.webp           public, transparent
//   <out>/private/templates/<id>/original.*  private copy of the source image
//   <out>/private/fonts/impacta-700.woff2    licensed font, never public
//   <out>/seed.sql                           rows for D1 (run after the schema migration)
//   <out>/report.md, report.json             everything skipped, flagged or merged
//
// Safe to re-run: images that already exist in <out> are reused unless --force.
//
// Usage:
//   node scripts/migrate-legacy/convert.mjs --dump <shimshia_memegen.sql> --src <files folder or files.zip> [--out legacy-out] [--force]

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { parseArgs } from "node:util";
import sharp from "sharp";
import AdmZip from "adm-zip";
import { parseDump } from "./sqldump.mjs";

const { values: args } = parseArgs({
  options: {
    dump: { type: "string" },
    src: { type: "string" },
    out: { type: "string", default: "legacy-out" },
    force: { type: "boolean", default: false },
    concurrency: { type: "string", default: String(Math.max(2, os.cpus().length)) },
  },
});
if (!args.dump || !args.src) {
  console.error("Usage: convert.mjs --dump <file.sql> --src <files folder or files.zip> [--out legacy-out] [--force]");
  process.exit(1);
}

const OUT = path.resolve(args.out);
const FULL_MAX = 1600;
const THUMB_W = 400;
const DUP_DISTANCE = 4; // max differing bits (of 64) to call two images near-duplicates
sharp.cache(false);

// ---------- source (folder or zip) ----------

function openSource(src) {
  if (src.toLowerCase().endsWith(".zip")) {
    const zip = new AdmZip(src);
    const entries = zip.getEntries().filter((e) => !e.isDirectory);
    // Allow both "cdn/..." and "files/cdn/..." layouts.
    const strip = (n) => n.replace(/\\/g, "/").replace(/^(.*\/)?(?=cdn\/|fonts\/|protected-fonts\/)/, "");
    const byDir = new Map();
    for (const e of entries) {
      const p = strip(e.entryName);
      const dir = path.posix.dirname(p);
      if (!byDir.has(dir)) byDir.set(dir, []);
      byDir.get(dir).push({ name: path.posix.basename(p), read: () => e.getData() });
    }
    return { list: (dir) => byDir.get(dir) ?? [] };
  }
  return {
    list(dir) {
      const full = path.join(src, ...dir.split("/"));
      if (!fs.existsSync(full)) return [];
      return fs
        .readdirSync(full, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => ({ name: d.name, read: () => fs.readFileSync(path.join(full, d.name)) }));
    },
  };
}

// Old file names sometimes ended up double-encoded on disk (UTF-8 bytes read as
// Windows-1255). Index every file under several keys so DB names still match.
const cp1255 = new TextDecoder("windows-1255");
// Loose key: NFC, lower case, drop C1 control bytes and treat no-break spaces as spaces
// (the double-encoding loses or mangles exactly those bytes).
const loose = (s) => s.normalize("NFC").replace(/[\u0080-\u009f]/g, "").replace(/\u00a0/g, " ").toLowerCase();
const keysFor = (name) => {
  const nfc = name.normalize("NFC");
  const moj = cp1255.decode(Buffer.from(nfc, "utf8"));
  return [name, nfc, loose(nfc), loose(moj), loose(nfc.trim()), loose(moj.trim())];
};
function indexFiles(files) {
  const map = new Map();
  for (const f of files) for (const k of [f.name, f.name.normalize("NFC"), loose(f.name), loose(f.name.trim())]) if (!map.has(k)) map.set(k, f);
  return {
    find(name) {
      for (const k of keysFor(name)) if (map.has(k)) return map.get(k);
      return null;
    },
  };
}

// ---------- helpers ----------

const exists = (p) => fs.existsSync(p);
const mkdirFor = (p) => fs.mkdirSync(path.dirname(p), { recursive: true });
const sqlStr = (v) => (v === null || v === undefined ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
const clean = (s) => (s ?? "").replace(/\s+/g, " ").trim() || null;

function cleanUrl(u) {
  const s = (u ?? "").trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return { url: s.replace(/^http:\/\//i, "https://") };
  // Text with a link inside it ("look here: https://..."): keep the first real link.
  const found = s.match(/(?<![\w:])https?:\/\/[^\s"'<>]+/i);
  if (found) return { url: found[0].replace(/^http:\/\//i, "https://"), fixedFrom: s };
  return { url: null, bad: s };
}

function slugify(s) {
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

async function dhash(buf) {
  const px = await sharp(buf, { animated: false, failOn: "none" }).greyscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, "0");
}
const hamming = (a, b) => {
  let x = BigInt("0x" + a) ^ BigInt("0x" + b);
  let n = 0;
  while (x) {
    n += Number(x & 1n);
    x >>= 1n;
  }
  return n;
};

async function pool(items, n, fn) {
  let i = 0;
  let done = 0;
  const workers = Array.from({ length: n }, async () => {
    while (i < items.length) {
      const item = items[i++];
      await fn(item);
      if (++done % 100 === 0) process.stdout.write(`  ${done}/${items.length}\n`);
    }
  });
  await Promise.all(workers);
}

// ---------- main ----------

const report = {
  generatedAt: new Date().toISOString(),
  templates: { inDump: 0, migrated: 0, skipped: [], fromThumbOnly: [], noHebrewName: [], badLinks: [], fixedLinks: [], animatedGif: [], unusedFiles: [] },
  stickers: { inDump: 0, migrated: 0, skipped: [], duplicates: [] },
  nearDuplicates: [],
  fonts: [],
};

const dump = parseDump(fs.readFileSync(args.dump, "utf8"));
const src = openSource(args.src);
const memeFull = indexFiles(src.list("cdn/i0/memes/full"));
const memeThumb = indexFiles(src.list("cdn/i0/memes/thumb"));
const itemFull = indexFiles(src.list("cdn/i0/items/full"));
const usedFiles = new Set();

// ----- templates -----
const memes = dump.memes ?? [];
report.templates.inDump = memes.length;
const slugs = new Set();
const tplRows = [];
console.log(`Templates: ${memes.length} rows`);

await pool(memes, Number(args.concurrency), async (m) => {
  const id = m.id;
  let file = memeFull.find(m.fileName);
  let fromThumb = false;
  if (!file) {
    file = memeThumb.find(m.fileName);
    fromThumb = !!file;
  }
  if (!file) {
    report.templates.skipped.push({ id, file: m.fileName, name: m.engName || m.hebName, reason: "image file not found" });
    return;
  }
  usedFiles.add(file);
  const ext = (path.extname(file.name).slice(1) || "jpg").toLowerCase();
  const fullOut = path.join(OUT, "media/templates", String(id), "full.webp");
  const thumbOut = path.join(OUT, "media/templates", String(id), "thumb.webp");
  const origOut = path.join(OUT, "private/templates", String(id), `original.${ext}`);
  try {
    let meta;
    const metaOut = path.join(OUT, "private/templates", String(id), "meta.json");
    if (!args.force && exists(fullOut) && exists(thumbOut) && exists(origOut) && exists(metaOut)) {
      meta = JSON.parse(fs.readFileSync(metaOut, "utf8"));
    } else {
      const buf = file.read();
      const info = await sharp(buf, { failOn: "none" }).metadata();
      if ((info.pages ?? 1) > 1) report.templates.animatedGif.push({ id, file: m.fileName });
      const base = () => sharp(buf, { animated: false, failOn: "none" }).rotate();
      mkdirFor(fullOut);
      mkdirFor(origOut);
      const full = await base()
        .resize({ width: FULL_MAX, height: FULL_MAX, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82, effort: 5 })
        .toFile(fullOut);
      await base().resize({ width: THUMB_W, withoutEnlargement: true }).webp({ quality: 72, effort: 5 }).toFile(thumbOut);
      fs.writeFileSync(origOut, buf);
      meta = { width: full.width, height: full.height, phash: await dhash(buf), bytesIn: buf.length };
      fs.writeFileSync(metaOut, JSON.stringify(meta));
    }
    if (fromThumb) report.templates.fromThumbOnly.push({ id, file: m.fileName, width: meta.width, height: meta.height });
    tplRows.push({ m, meta, ext });
  } catch (e) {
    fs.rmSync(path.join(OUT, "media/templates", String(id)), { recursive: true, force: true });
    fs.rmSync(path.join(OUT, "private/templates", String(id)), { recursive: true, force: true });
    report.templates.skipped.push({ id, file: m.fileName, name: m.engName || m.hebName, reason: `could not convert: ${String(e.message).split("\n")[0]}` });
  }
});

tplRows.sort((a, b) => a.m.id - b.m.id);
for (const f of src.list("cdn/i0/memes/full")) if (!usedFiles.has(f)) report.templates.unusedFiles.push(f.name);

const tplSql = [];
const statSql = [];
for (const { m, meta } of tplRows) {
  const titleEn = clean(m.engName);
  const titleHe = clean(m.hebName);
  if (!titleHe) report.templates.noHebrewName.push({ id: m.id, titleEn });
  let base = slugify(titleEn) || slugify(path.parse(m.fileName).name) || `t-${m.id}`;
  let slug = base;
  for (let n = 2; slugs.has(slug); n++) slug = `${base}-${n}`;
  slugs.add(slug);
  const link = cleanUrl(m.link);
  if (link?.bad) report.templates.badLinks.push({ id: m.id, link: link.bad });
  if (link?.fixedFrom) report.templates.fixedLinks.push({ id: m.id, from: link.fixedFrom, to: link.url });
  const lastUsed = m.lastTimeUsed ? Math.floor(Date.parse(m.lastTimeUsed.replace(" ", "T") + "Z") / 1000) : null;
  tplSql.push(
    `(${m.id},${sqlStr(slug)},${sqlStr(titleHe)},${sqlStr(titleEn)},${sqlStr(clean(m.description))},${sqlStr(link?.url ?? null)},` +
      `'${m.israeli ? "il" : "intl"}','published',${m.popular ? 1 : 0},'templates/${m.id}/full.webp',${meta.width},${meta.height},` +
      `${sqlStr(meta.phash)},${m.id},${sqlStr(m.fileName)},unixepoch(),unixepoch(),unixepoch())`,
  );
  statSql.push(`(${m.id},${m.timesUsed | 0},${m.useCount | 0},0,${lastUsed ?? "NULL"})`);
  m.slug = slug;
}
report.templates.migrated = tplRows.length;

// near-duplicate images (dHash)
for (let i = 0; i < tplRows.length; i++)
  for (let j = i + 1; j < tplRows.length; j++) {
    const d = hamming(tplRows[i].meta.phash, tplRows[j].meta.phash);
    if (d <= DUP_DISTANCE)
      report.nearDuplicates.push({ a: tplRows[i].m.id, b: tplRows[j].m.id, aName: tplRows[i].m.engName, bName: tplRows[j].m.engName, distance: d });
  }

// ----- stickers -----
const items = dump.items ?? [];
report.stickers.inDump = items.length;
const seenItemFiles = new Map();
const stkSql = [];
console.log(`Stickers: ${items.length} rows`);
for (const [order, it] of items.entries()) {
  if (seenItemFiles.has(it.fileName)) {
    report.stickers.duplicates.push({ id: it.id, sameAs: seenItemFiles.get(it.fileName), file: it.fileName });
    continue;
  }
  const file = itemFull.find(it.fileName);
  if (!file) {
    report.stickers.skipped.push({ id: it.id, file: it.fileName, reason: "image file not found" });
    continue;
  }
  seenItemFiles.set(it.fileName, it.id);
  const out = path.join(OUT, "media/stickers", `${it.id}.webp`);
  try {
    mkdirFor(out);
    const buf = file.read();
    const r = await sharp(buf)
      .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 88, alphaQuality: 100, effort: 5 })
      .toFile(out);
    const nameHe = null; // old stickers have no names; add them in the admin panel
    stkSql.push(
      `(${it.id},${sqlStr(nameHe)},NULL,'published','stickers/${it.id}.webp',${r.width},${r.height},${order},0,${it.id},${sqlStr(it.fileName)},unixepoch())`,
    );
    report.stickers.migrated++;
  } catch (e) {
    report.stickers.skipped.push({ id: it.id, file: it.fileName, reason: `could not convert: ${String(e.message).split("\n")[0]}` });
  }
}

// ----- fonts -----
const fontSql = [];
const impacta = src.list("protected-fonts").find((f) => /^impacta.*\.ttf$/i.test(f.name));
if (impacta) {
  const out = path.join(OUT, "private/fonts/impacta-700.woff2");
  mkdirFor(out);
  const { default: wawoff2 } = await import("wawoff2");
  fs.writeFileSync(out, Buffer.from(await wawoff2.compress(impacta.read())));
  report.fonts.push({ family: "Impacta", file: "private/fonts/impacta-700.woff2", from: impacta.name });
  fontSql.push(
    `('licensed','Impacta','אימפקטה','[700]',1,'private/fonts/impacta-700.woff2','עודד עזר','https://www.hebrewtypography.com/',1,1,0,1)`,
  );
} else {
  report.fonts.push({ family: "Impacta", error: "impacta_*.ttf not found in protected-fonts" });
}
fontSql.push(
  `('google','Alef','אלף','[400,700]',1,NULL,'הגילדה','https://fonts.google.com/specimen/Alef',0,1,1,1)`,
  `('google','Noto Sans Hebrew','נוטו סנס','[400,700]',1,NULL,'Google','https://fonts.google.com/noto/specimen/Noto+Sans+Hebrew',0,1,2,1)`,
  `('google','Open Sans','אופן סאנס','[300,400,700,800]',1,NULL,'Google','https://fonts.google.com/specimen/Open+Sans',0,1,3,1)`,
);

// ----- seed.sql -----
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
let seed = `-- Generated by scripts/migrate-legacy/convert.mjs on ${report.generatedAt}\n-- Re-running replaces the migrated rows; rows created later in the admin panel are kept.\n\n`;
for (const c of chunk(tplSql, 50))
  seed += `INSERT OR REPLACE INTO templates (id,slug,title_he,title_en,description_he,info_url,origin,status,is_featured,image_key,width,height,phash,legacy_id,legacy_file,created_at,updated_at,published_at) VALUES\n${c.join(",\n")};\n\n`;
for (const c of chunk(statSql, 100))
  seed += `INSERT OR REPLACE INTO template_stats (template_id,opens_total,downloads_total,shares_total,last_used_at) VALUES\n${c.join(",\n")};\n\n`;
if (stkSql.length)
  seed += `INSERT OR REPLACE INTO stickers (id,name_he,category,status,image_key,width,height,sort_order,uses_total,legacy_id,legacy_file,created_at) VALUES\n${stkSql.join(",\n")};\n\n`;
seed += `INSERT INTO fonts (source,family,label_he,weights,supports_hebrew,file_key,credit_name,credit_url,is_default,is_pinned,sort_order,is_active) VALUES\n${fontSql.join(",\n")}\nON CONFLICT(family) DO NOTHING;\n`;
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "seed.sql"), seed);

// ----- manifest: exactly the objects to upload -----
const manifest = { media: [], private: [] };
for (const { m, ext } of tplRows) {
  manifest.media.push(`templates/${m.id}/full.webp`, `templates/${m.id}/thumb.webp`);
  manifest.private.push(`templates/${m.id}/original.${ext}`);
}
for (const it of items) if (seenItemFiles.get(it.fileName) === it.id && exists(path.join(OUT, "media/stickers", `${it.id}.webp`))) manifest.media.push(`stickers/${it.id}.webp`);
if (impacta) manifest.private.push("private/fonts/impacta-700.woff2".replace(/^private\//, ""));
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));

// ----- report -----
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
const sizeOf = (dir) => {
  let total = 0;
  if (!exists(dir)) return 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) total += fs.statSync(path.join(e.parentPath, e.name)).size;
  return total;
};
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;
const t = report.templates;
const list = (rows, fmt) => (rows.length ? rows.map((r) => `- ${fmt(r)}`).join("\n") : "_None._");
const md = `# Migration report

Generated ${report.generatedAt}

| | In old DB | Migrated | Skipped |
|---|---|---|---|
| Templates | ${t.inDump} | ${t.migrated} | ${t.skipped.length} |
| Stickers | ${report.stickers.inDump} | ${report.stickers.migrated} | ${report.stickers.skipped.length + report.stickers.duplicates.length} |

Public images: ${mb(sizeOf(path.join(OUT, "media")))}. Private originals and fonts: ${mb(sizeOf(path.join(OUT, "private")))}.

## Skipped templates (${t.skipped.length})
${list(t.skipped, (r) => `#${r.id} ${r.name ?? ""} (\`${r.file}\`): ${r.reason}`)}

## Converted from the small thumbnail only (${t.fromThumbOnly.length})
The full-size file was missing, so these use the old thumbnail. Replace the image in the admin panel.
${list(t.fromThumbOnly, (r) => `#${r.id} \`${r.file}\` (${r.width}×${r.height})`)}

## Animated GIFs, first frame only (${t.animatedGif.length})
${list(t.animatedGif, (r) => `#${r.id} \`${r.file}\``)}

## No Hebrew name (${t.noHebrewName.length})
Published as before. The admin panel will list them under the "no Hebrew name" filter.
${list(t.noHebrewName, (r) => `#${r.id} ${r.titleEn ?? ""}`)}

## Info links taken out of surrounding text (${t.fixedLinks.length})
${list(t.fixedLinks, (r) => `#${r.id}: \`${r.from}\` → ${r.to}`)}

## Links that are not web addresses (${t.badLinks.length})
Dropped from the info link field.
${list(t.badLinks, (r) => `#${r.id}: \`${r.link}\``)}

## Possible duplicate templates (${report.nearDuplicates.length})
Pairs whose images look almost the same. Both are migrated; merge them later in the admin panel.
${list(report.nearDuplicates, (r) => `#${r.a} ${r.aName} ↔ #${r.b} ${r.bName} (difference ${r.distance}/64)`)}

## Image files with no row in the database (${t.unusedFiles.length})
Not migrated.
${list(t.unusedFiles, (r) => `\`${r}\``)}

## Stickers
Skipped:
${list(report.stickers.skipped, (r) => `#${r.id} \`${r.file}\`: ${r.reason}`)}

Duplicate rows (same file as another sticker, migrated once):
${list(report.stickers.duplicates, (r) => `#${r.id} \`${r.file}\` is the same as #${r.sameAs}`)}

## Fonts
${list(report.fonts, (r) => (r.error ? `${r.family}: ${r.error}` : `${r.family} → \`${r.file}\` (private bucket)`))}
`;
fs.writeFileSync(path.join(OUT, "report.md"), md);
console.log(`\nDone. Templates ${t.migrated}/${t.inDump}, stickers ${report.stickers.migrated}/${report.stickers.inDump}.`);
console.log(`Report: ${path.join(OUT, "report.md")}`);
