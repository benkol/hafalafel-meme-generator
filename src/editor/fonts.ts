// Fonts for the editor: the whole Google Fonts catalog (loaded one family at a time, only when picked)
// plus licensed fonts (Impacta) fetched through the protected endpoint and registered from memory.
import googleList from "../data/google-fonts.json";

export type GoogleFont = { f: string; c: string; w: number[]; he?: 1 };
export const GOOGLE_FONTS = googleList as GoogleFont[];
const googleByName = new Map(GOOGLE_FONTS.map((g) => [g.f, g]));

export type FontChoice = {
  /** Name used on the canvas. For licensed fonts this is a neutral internal name. */
  family: string;
  label: string;
  weights: number[];
  source: "google" | "licensed";
  hebrew: boolean;
  pinned?: boolean;
  credit?: string | null;
  creditUrl?: string | null;
};

type ApiFont = {
  source: "google" | "licensed";
  family: string;
  label: string | null;
  weights: number[];
  isDefault: boolean;
  isPinned: boolean;
  credit: string | null;
  creditUrl: string | null;
};

// Licensed fonts get a neutral name inside the app so they don't show up by name in the font list.
const internalName = (family: string) => `fm-${family.toLowerCase().replace(/[^a-z0-9]+/g, "")}-x`;

/** Fallback used when the licensed default can't be loaded (for example locally without the font file). */
export const FALLBACK: FontChoice = { family: "Heebo", label: "Heebo", weights: [400, 700, 800, 900], source: "google", hebrew: true };

let pinnedCache: Promise<{ pinned: FontChoice[]; defaultFont: FontChoice; credits: FontChoice[] }> | null = null;
export function loadPinnedFonts() {
  pinnedCache ??= fetch("/api/fonts")
    .then((r) => (r.ok ? (r.json() as Promise<{ fonts: ApiFont[] }>) : { fonts: [] }))
    .catch(() => ({ fonts: [] as ApiFont[] }))
    .then(({ fonts }) => {
      const list = fonts.map<FontChoice & { isDefault: boolean }>((f) => ({
        family: f.source === "licensed" ? internalName(f.family) : f.family,
        label: f.label || f.family,
        weights: f.weights?.length ? f.weights : (googleByName.get(f.family)?.w ?? [400]),
        source: f.source,
        hebrew: true,
        pinned: true,
        credit: f.credit,
        creditUrl: f.creditUrl,
        isDefault: f.isDefault,
        _api: f.family,
      }));
      for (const f of list) if (f.source === "licensed") licensedApiName.set(f.family, (f as unknown as { _api: string })._api);
      const pinned = list.filter((f) => f.pinned);
      return { pinned, defaultFont: list.find((f) => f.isDefault) ?? FALLBACK, credits: list };
    });
  return pinnedCache;
}
const licensedApiName = new Map<string, string>();

export function googleChoice(g: GoogleFont): FontChoice {
  return { family: g.f, label: g.f, weights: g.w, source: "google", hebrew: !!g.he };
}

const loaded = new Map<string, Promise<boolean>>();
const cssUrl = (family: string, weights: number[]) =>
  `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, "+")}:wght@${weights.join(";")}&display=block`;

/** Load a font and resolve once the browser can draw with it. Resolves false if it failed. */
export function loadFont(font: FontChoice, weight: number): Promise<boolean> {
  const key = `${font.family}:${weight}`;
  let p = loaded.get(key);
  if (!p) {
    p = (font.source === "licensed" ? loadLicensed(font, weight) : loadGoogle(font, weight)).catch(() => false);
    p.then((ok) => !ok && loaded.delete(key));
    loaded.set(key, p);
  }
  return p;
}

async function loadGoogle(font: FontChoice, weight: number) {
  const w = font.weights.includes(weight) ? weight : nearestWeight(font.weights, weight);
  const href = cssUrl(font.family, [w]);
  if (!document.querySelector(`link[href="${CSS.escape(href)}"]`)) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    document.head.append(link);
    await new Promise((res, rej) => ((link.onload = res), (link.onerror = rej)));
  }
  const faces = await document.fonts.load(`${w} 40px "${font.family}"`, "אבג abc");
  return faces.length > 0;
}

async function loadLicensed(font: FontChoice, weight: number) {
  const api = licensedApiName.get(font.family);
  if (!api) return false;
  const tr = await fetch("/api/font/token", { credentials: "same-origin" });
  if (!tr.ok) return false;
  const { token } = (await tr.json()) as { token: string };
  const r = await fetch(`/api/font/${encodeURIComponent(api.toLowerCase())}?w=${weight}`, {
    credentials: "same-origin",
    headers: { "X-Font-Token": token },
    cache: "no-store",
  });
  if (!r.ok) return false;
  const bytes = new Uint8Array(await r.arrayBuffer());
  const mask = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= mask[i & 31];
  const face = new FontFace(font.family, bytes.buffer, { weight: String(weight) });
  await face.load();
  document.fonts.add(face);
  return true;
}

export const nearestWeight = (weights: number[], want: number) =>
  weights.reduce((best, w) => (Math.abs(w - want) < Math.abs(best - want) ? w : best), weights[0] ?? 400);

/** Load just the glyphs of a font's own name so the picker can show each font in its face. */
const previewed = new Set<string>();
export function previewFont(font: FontChoice, sample: string) {
  if (font.source !== "google" || previewed.has(font.family)) return;
  previewed.add(font.family);
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family).replace(/%20/g, "+")}&text=${encodeURIComponent(sample)}&display=swap`;
  document.head.append(link);
}

export const WEIGHT_LABELS: Record<number, string> = {
  100: "דק מאוד",
  200: "דק",
  300: "קל",
  400: "רגיל",
  500: "בינוני",
  600: "חצי מודגש",
  700: "מודגש",
  800: "מודגש מאוד",
  900: "שחור",
};
