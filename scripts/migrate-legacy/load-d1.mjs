#!/usr/bin/env node
// Loads legacy-out/seed.sql into the remote D1 database through the Cloudflare API.
// Run after the schema migration (`npm run db:migrate`). Safe to re-run.
//
// Needs in .env:
//   CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN (permission "D1: Edit"), D1_DATABASE_ID
//
// Usage: node --env-file=.env scripts/migrate-legacy/load-d1.mjs [--out legacy-out]

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: { out: { type: "string", default: "legacy-out" } } });
const { CLOUDFLARE_ACCOUNT_ID: acct, CLOUDFLARE_API_TOKEN: token, D1_DATABASE_ID: db } = process.env;
if (!acct || !token || !db) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and D1_DATABASE_ID (see the comment at the top of this file).");
  process.exit(1);
}

const seed = fs.readFileSync(path.join(path.resolve(args.out), "seed.sql"), "utf8");
// Statements in seed.sql are separated by a blank line; comments are dropped.
const statements = seed
  .split(/;\n\n/)
  .map((s) => s.replace(/^--.*$/gm, "").trim())
  .filter(Boolean)
  .map((s) => (s.endsWith(";") ? s : s + ";"));

const url = `https://api.cloudflare.com/client/v4/accounts/${acct}/d1/database/${db}/query`;
let n = 0;
for (const sql of statements) {
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ sql }),
  });
  const json = await res.json();
  if (!res.ok || !json.success) {
    console.error(`Statement ${n + 1} failed:`, JSON.stringify(json.errors ?? json).slice(0, 500));
    process.exit(1);
  }
  n++;
  if (n % 10 === 0) console.log(`  ${n}/${statements.length}`);
}
console.log(`Done: ${n} statements applied.`);
