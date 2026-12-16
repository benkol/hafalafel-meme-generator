// "Image from a link": the browser first tries to load the image directly. Most sites don't allow
// that (CORS), so this fetches it instead. Unlike the old image-proxy.php it only returns images,
// only from public http(s) addresses, at most 10 MB, and never passes cookies or headers through.
import type { Context } from "hono";
import type { App } from "./index";

const MAX = 10 * 1024 * 1024;
const TYPES = /^image\/(jpeg|png|webp|gif|avif)$/;
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/i;

export async function fetchImage(c: Context<App>) {
  const site = c.req.header("Sec-Fetch-Site");
  if (site && site !== "same-origin") return c.json({ error: "forbidden" }, 403);
  let url: URL;
  try {
    url = new URL(c.req.query("url") ?? "");
  } catch {
    return c.json({ error: "bad_url" }, 400);
  }
  if (!/^https?:$/.test(url.protocol) || PRIVATE_HOST.test(url.hostname) || url.username || url.password)
    return c.json({ error: "bad_url" }, 400);

  let res: Response;
  try {
    res = await fetch(url.toString(), { headers: { Accept: "image/*" }, redirect: "follow", cf: { cacheTtl: 3600 } } as RequestInit);
  } catch {
    return c.json({ error: "fetch_failed" }, 502);
  }
  const type = (res.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  if (!res.ok || !TYPES.test(type)) return c.json({ error: "not_image" }, 415);
  if (Number(res.headers.get("Content-Length") ?? 0) > MAX) return c.json({ error: "too_large" }, 413);

  // Read with a cap, since Content-Length can be missing or wrong.
  const reader = res.body!.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) {
      await reader.cancel();
      return c.json({ error: "too_large" }, 413);
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks as unknown as ArrayBuffer[], { type }), {
    headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
