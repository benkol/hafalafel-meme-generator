// The published catalog: fetched once, searched in the browser.
import { useEffect, useState } from "react";

export type Template = {
  id: number;
  slug: string;
  he: string | null;
  en: string | null;
  desc: string | null;
  info: string | null;
  origin: "il" | "intl";
  featured: boolean;
  key: string;
  w: number;
  h: number;
  opens: number | null;
  aliases?: string | null;
};

export type Catalog = { mediaBase: string; templates: Template[]; bySlug: Map<string, Template>; byId: Map<number, Template> };

let cache: Promise<Catalog> | null = null;

export function loadCatalog(): Promise<Catalog> {
  cache ??= fetch("/api/catalog")
    .then((r) => {
      if (!r.ok) throw new Error(`catalog ${r.status}`);
      return r.json() as Promise<{ mediaBase: string; templates: Template[]; merged?: [number, string, number][] }>;
    })
    .then(({ merged = [], ...d }) => {
      for (const t of d.templates) (t as Template & { _s: string })._s = normalize([t.he, t.en, t.desc, t.slug, t.aliases].join(" "));
      const bySlug = new Map(d.templates.map((t) => [t.slug, t]));
      const byId = new Map(d.templates.map((t) => [t.id, t]));
      // Templates merged into another one: their old slug and id (favourites, recents, links) find the one that stayed.
      for (const [id, slug, into] of merged) {
        const t = byId.get(into);
        if (!t) continue;
        if (!byId.has(id)) byId.set(id, t);
        if (!bySlug.has(slug)) bySlug.set(slug, t);
      }
      return { ...d, mediaBase: d.mediaBase.replace(/\/$/, ""), bySlug, byId };
    })
    .catch((e) => {
      cache = null; // let the next visit retry
      throw e;
    });
  return cache;
}

export function useCatalog() {
  const [state, setState] = useState<{ data?: Catalog; error?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadCatalog().then(
      (data) => live && setState({ data }),
      () => live && setState({ error: true }),
    );
    return () => {
      live = false;
    };
  }, [attempt]);
  return { ...state, retry: () => (setState({}), setAttempt((a) => a + 1)) };
}

export const titleOf = (t: Template) => t.he || t.en || t.slug;
export const fullUrl = (c: Catalog, t: Template) => `${c.mediaBase}/${t.key}`;
/** templates/1/full.webp -> templates/1/thumb.webp (also full-<version>.webp after an image is replaced). */
export const thumbKey = (key: string) => key.replace(/full(-\w+)?\.webp$/, "thumb$1.webp");
export const thumbUrl = (c: Catalog, t: Template) => `${c.mediaBase}/${thumbKey(t.key)}`;

// Hebrew-aware normalisation: lower case, no niqqud or geresh/quotes, final letters folded.
const FINALS: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };
export function normalize(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[֑-ׇ̀-ͯ]/g, "")
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/["'`׳״’‘“”\-_.,!?:;()[\]/\\]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Every word of the query must appear somewhere in the template's names or description. */
export function search(list: Template[], query: string) {
  const words = normalize(query).split(" ").filter(Boolean);
  if (!words.length) return list;
  return list.filter((t) => {
    const s = (t as Template & { _s: string })._s;
    return words.every((w) => s.includes(w));
  });
}
