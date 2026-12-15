#!/usr/bin/env node
// Builds src/data/google-fonts.json: every Google Font family with its weights,
// category and whether it supports Hebrew. Source: the METADATA.pb files in the
// public github.com/google/fonts repository (no API key needed).
//
// Usage:
//   node scripts/fonts/build-google-fonts.mjs            (clones google/fonts sparsely into a temp folder)
//   node scripts/fonts/build-google-fonts.mjs --src <path to an existing google/fonts checkout>
//
// Re-run when you want newly added Google Fonts to show up in the editor.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const { values: args } = parseArgs({ options: { src: { type: "string" } } });

let src = args.src;
if (!src) {
  src = fs.mkdtempSync(path.join(os.tmpdir(), "gfonts-"));
  const git = (...a) => execFileSync("git", a, { cwd: src, stdio: "inherit" });
  console.log("Cloning google/fonts (metadata only, about 2,000 small files)...");
  execFileSync("git", ["clone", "-q", "--depth", "1", "--filter=blob:none", "--sparse", "https://github.com/google/fonts.git", src], { stdio: "inherit" });
  git("sparse-checkout", "set", "--no-cone", "/ofl/*/METADATA.pb", "/apache/*/METADATA.pb", "/ufl/*/METADATA.pb");
}

const CATEGORY = { SANS_SERIF: "sans", SERIF: "serif", DISPLAY: "display", HANDWRITING: "hand", MONOSPACE: "mono" };
const out = [];
for (const lic of ["ofl", "apache", "ufl"]) {
  const dir = path.join(src, lic);
  if (!fs.existsSync(dir)) continue;
  for (const fam of fs.readdirSync(dir)) {
    const file = path.join(dir, fam, "METADATA.pb");
    if (!fs.existsSync(file)) continue;
    const pb = fs.readFileSync(file, "utf8");
    const name = pb.match(/^name: "(.*)"/m)?.[1];
    if (!name) continue;
    const subsets = [...pb.matchAll(/^subsets: "(.*)"/gm)].map((m) => m[1]);
    const category = CATEGORY[pb.match(/^category: "(.*)"/m)?.[1]] ?? "sans";
    const weights = new Set();
    for (const m of pb.matchAll(/fonts \{[^}]*?style: "normal"[^}]*?weight: (\d+)/g)) weights.add(Number(m[1]));
    // Variable fonts list one file; the usable weights come from the wght axis.
    const axis = pb.match(/axes \{\s*tag: "wght"\s*min_value: ([\d.]+)\s*max_value: ([\d.]+)/);
    if (axis) for (let w = 100; w <= 900; w += 100) if (w >= Number(axis[1]) && w <= Number(axis[2])) weights.add(w);
    if (!weights.size) continue; // italic-only families
    const entry = { f: name, c: category, w: [...weights].sort((a, b) => a - b) };
    if (subsets.includes("hebrew")) entry.he = 1;
    out.push(entry);
  }
}
out.sort((a, b) => a.f.localeCompare(b.f));
const dest = path.resolve("src/data/google-fonts.json");
fs.writeFileSync(dest, JSON.stringify(out));
console.log(`Wrote ${out.length} families (${out.filter((f) => f.he).length} with Hebrew) to ${dest}`);
