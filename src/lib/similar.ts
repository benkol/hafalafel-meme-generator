import { normalize, type Template } from "./catalog";

// "Similar templates": shared words in names and descriptions, weighted by how rare each word is,
// so "מזוז" links two templates and "the" or "אני" barely count.

const NAME_WEIGHT = 1;
const DESC_WEIGHT = 0.5;
/** Words in more than this share of templates are treated as filler and ignored. */
const MAX_SHARE = 0.015;
/** Below this score a match is noise; the rest of the list is filled with popular templates. */
const MIN_SCORE = 3;

type Doc = { name: Set<string>; desc: Set<string> };
type Index = { docs: Map<number, Doc>; idf: Map<string, number> };

const words = (s: string | null | undefined) => new Set(normalize(s ?? "").split(" ").filter((w) => w.length > 2));

const cache = new WeakMap<Template[], Index>();

function index(list: Template[]): Index {
  let ix = cache.get(list);
  if (ix) return ix;
  const docs = new Map<number, Doc>();
  const df = new Map<string, number>();
  for (const t of list) {
    const name = words(`${t.he ?? ""} ${t.en ?? ""}`);
    const desc = words(t.desc);
    for (const w of name) desc.delete(w);
    docs.set(t.id, { name, desc });
    for (const w of new Set([...name, ...desc])) df.set(w, (df.get(w) ?? 0) + 1);
  }
  const n = list.length;
  const idf = new Map<string, number>();
  for (const [w, c] of df) if (c > 1 && c <= Math.max(3, n * MAX_SHARE)) idf.set(w, Math.log(n / c));
  ix = { docs, idf };
  cache.set(list, ix);
  return ix;
}

function score(a: Doc, b: Doc, idf: Map<string, number>) {
  let s = 0;
  for (const w of new Set([...a.name, ...a.desc])) {
    const v = idf.get(w);
    if (!v) continue;
    const inName = a.name.has(w), otherName = b.name.has(w);
    if (!otherName && !b.desc.has(w)) continue;
    s += v * (inName && otherName ? NAME_WEIGHT : DESC_WEIGHT);
  }
  return s;
}

/** Up to `limit` templates like `t`. `list` is in popularity order, which breaks ties and fills the rest. */
export function similarTemplates(list: Template[], t: Template, limit = 12): Template[] {
  const { docs, idf } = index(list);
  const me = docs.get(t.id);
  if (!me) return [];
  const matches = list
    .map((o, i) => ({ o, i, s: o.id === t.id ? 0 : score(me, docs.get(o.id)!, idf) }))
    .filter((x) => x.s >= MIN_SCORE)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.o);
  if (matches.length >= limit) return matches;
  const taken = new Set([t.id, ...matches.map((o) => o.id)]);
  const fill = list.filter((o) => !taken.has(o.id) && o.origin === t.origin).slice(0, limit - matches.length);
  return [...matches, ...fill];
}
