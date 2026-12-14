#!/usr/bin/env node
// Uploads the output of convert.mjs to R2, using R2's S3-compatible API.
// Safe to re-run: objects already in the bucket with the same size are skipped.
//
// Needs an R2 API token (Cloudflare dashboard → R2 → Manage API tokens → "Object Read & Write"):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY   (put them in .env, never commit it)
//
// Usage:
//   node --env-file=.env scripts/migrate-legacy/upload.mjs [--out legacy-out] [--media falafel-memes-media] [--private falafel-memes-private]
// Then load the rows into D1:
//   npx wrangler d1 execute falafel-memes --remote --file legacy-out/seed.sql

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { S3Client, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";

const { values: args } = parseArgs({
  options: {
    out: { type: "string", default: "legacy-out" },
    media: { type: "string", default: "falafel-memes-media" },
    private: { type: "string", default: "falafel-memes-private" },
    concurrency: { type: "string", default: "12" },
  },
});

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
  console.error("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY (see the comment at the top of this file).");
  process.exit(1);
}

const OUT = path.resolve(args.out);
const manifest = JSON.parse(fs.readFileSync(path.join(OUT, "manifest.json"), "utf8"));
const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

const TYPES = { webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", woff2: "font/woff2" };
const jobs = [
  ...manifest.media.map((key) => ({ bucket: args.media, key, file: path.join(OUT, "media", key), cache: "public, max-age=31536000, immutable" })),
  ...manifest.private.map((key) => ({ bucket: args.private, key, file: path.join(OUT, "private", key), cache: "private, no-store" })),
];

let uploaded = 0, skipped = 0, failed = 0, i = 0;
async function run(job) {
  const body = fs.readFileSync(job.file);
  try {
    const head = await s3.send(new HeadObjectCommand({ Bucket: job.bucket, Key: job.key }));
    if (head.ContentLength === body.length) return skipped++;
  } catch (e) {
    if (e.$metadata?.httpStatusCode !== 404 && e.name !== "NotFound") throw e;
  }
  const ext = path.extname(job.key).slice(1).toLowerCase();
  await s3.send(
    new PutObjectCommand({ Bucket: job.bucket, Key: job.key, Body: body, ContentType: TYPES[ext] ?? "application/octet-stream", CacheControl: job.cache }),
  );
  uploaded++;
}

console.log(`Uploading ${jobs.length} files...`);
await Promise.all(
  Array.from({ length: Number(args.concurrency) }, async () => {
    while (i < jobs.length) {
      const job = jobs[i++];
      for (let attempt = 1; ; attempt++) {
        try {
          await run(job);
          break;
        } catch (e) {
          if (attempt >= 3) {
            failed++;
            console.error(`FAILED ${job.bucket}/${job.key}: ${e.message}`);
            break;
          }
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
      const n = uploaded + skipped + failed;
      if (n % 250 === 0) console.log(`  ${n}/${jobs.length}`);
    }
  }),
);
console.log(`Done: ${uploaded} uploaded, ${skipped} already there, ${failed} failed.`);
if (failed) process.exit(1);
