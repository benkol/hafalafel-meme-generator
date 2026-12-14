#!/usr/bin/env node
// Applies migrations/*.sql to D1. Reads the database id from cloudflare.config.ts.
// Usage: node scripts/d1-migrate.mjs [--local]
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const cfg = fs.readFileSync(new URL("../cloudflare.config.ts", import.meta.url), "utf8");
const id = cfg.match(/bindings\.d1\(\{[^}]*id:\s*"([^"]+)"/s)?.[1];
if (!id) throw new Error("No D1 id found in cloudflare.config.ts");
const local = process.argv.includes("--local");
if (!local && id.startsWith("00000000-")) {
  console.error("cloudflare.config.ts still has the placeholder D1 id. Create the database and paste its id first.");
  process.exit(1);
}
const r = spawnSync("npx", ["cf", "d1", "migrations", "apply", id, "--dir", "migrations", ...(local ? ["--local"] : [])], { stdio: "inherit", shell: process.platform === "win32" });
process.exit(r.status ?? 1);
