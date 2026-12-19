// Cached copies of the public read-only data (catalog, stickers, fonts, sitemap), so page views don't read D1.
//
// D1's free plan allows 5,000,000 rows read a day. Building the catalog reads every published template plus its
// stats and search words (~7-10k rows), and every page load (people, and search engines rendering /t/<slug>
// pages) asks for it. Cache-Control alone doesn't help: Cloudflare doesn't cache a Worker's own responses.
//
// Two layers:
//   1. The data center's cache (caches.default), a few minutes. Free, no D1 or R2 reads.
//   2. A JSON copy in the private R2 bucket (cache/<name>.json), rebuilt from D1 when older than its max age.
//      Admin changes delete these copies so they are rebuilt on the next request.
// If D1 fails (for example, the daily limit is reached) the last R2 copy is served, however old it is.
import type { Context } from "hono";
import type { App, Env } from "./index";

const EDGE_SECONDS = 300;
export const SNAPSHOTS = ["catalog", "stickers", "fonts", "sitemap"] as const;
type Name = (typeof SNAPSHOTS)[number];

const r2Key = (name: Name) => `cache/${name}.json`;
const edgeKey = (name: Name, url: string) => new Request(new URL(`/__snapshot/${name}`, url).toString());

type Stored<T> = { at: number; data: T };

export async function snapshot<T>(c: Context<App>, name: Name, maxAgeSeconds: number, build: () => Promise<T>): Promise<T> {
  const edge = typeof caches !== "undefined" ? caches.default : null;
  const key = edgeKey(name, c.req.url);
  const hit = await edge?.match(key).catch(() => undefined);
  if (hit) return ((await hit.json()) as Stored<T>).data;

  const obj = await c.env.PRIVATE.get(r2Key(name)).catch(() => null);
  const stored = obj ? ((await obj.json().catch(() => null)) as Stored<T> | null) : null;
  let out = stored;
  if (!stored || Date.now() - stored.at > maxAgeSeconds * 1000) {
    try {
      out = { at: Date.now(), data: await build() };
      const body = JSON.stringify(out);
      c.executionCtx.waitUntil(c.env.PRIVATE.put(r2Key(name), body, { httpMetadata: { contentType: "application/json" } }));
    } catch (e) {
      if (!stored) throw e;
      console.warn(`snapshot ${name}: D1 failed, serving the copy from ${new Date(stored.at).toISOString()}`, e);
    }
  }
  if (edge && out) {
    const res = new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${EDGE_SECONDS}` } });
    c.executionCtx.waitUntil(edge.put(key, res).catch(() => {}));
  }
  return out!.data;
}

/** After an admin change: rebuild everything on the next request. The data-center cache catches up within 5 minutes. */
export async function invalidateSnapshots(env: Env, url: string) {
  await env.PRIVATE.delete(SNAPSHOTS.map(r2Key));
  if (typeof caches !== "undefined") await Promise.all(SNAPSHOTS.map((n) => caches.default.delete(edgeKey(n, url)).catch(() => false)));
}
