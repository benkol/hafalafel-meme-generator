// Licensed font delivery (Impacta). The file sits in the PRIVATE bucket and is never at a public URL.
// The page asks for a short-lived token tied to a session cookie, then fetches the bytes scrambled with
// a key derived from that token. The editor unscrambles them in memory and registers them with the
// FontFace API under a neutral name. This stops casual downloading and hotlinking; a determined user
// can still extract any font a browser can draw with.
import { Hono, type Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import type { App } from "./index";

const TTL = 300; // seconds
const COOKIE = "fm_s";
const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function hmac(secret: string, data: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
const sha = async (s: string) => b64url(await crypto.subtle.digest("SHA-256", enc.encode(s)));

// Per-isolate limiter: a soft brake, not a guarantee (each Cloudflare location has its own isolates).
const hits = new Map<string, { n: number; until: number }>();
function limited(ip: string, max: number) {
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.until < now) {
    if (hits.size > 5000) hits.clear();
    hits.set(ip, { n: 1, until: now + 10 * 60_000 });
    return false;
  }
  return ++h.n > max;
}

const sameSite = (c: Context<App>) => {
  const site = c.req.header("Sec-Fetch-Site");
  if (site && site !== "same-origin") return false;
  const ref = c.req.header("Referer") || c.req.header("Origin");
  if (ref) {
    try {
      if (new URL(ref).host !== new URL(c.req.url).host) return false;
    } catch {
      return false;
    }
  }
  return true;
};

export const fontRoutes = new Hono<App>();

fontRoutes.get("/token", async (c) => {
  const secret = c.env.FONT_SECRET;
  if (!secret) return c.json({ error: "not_configured" }, 503);
  if (!sameSite(c)) return c.json({ error: "forbidden" }, 403);
  let sid = getCookie(c, COOKIE);
  if (!sid || !/^[\w-]{22,}$/.test(sid)) {
    sid = b64url(crypto.getRandomValues(new Uint8Array(18)));
    setCookie(c, COOKIE, sid, { httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Strict", path: "/api/font", maxAge: 86400 });
  }
  const payload = `${Math.floor(Date.now() / 1000) + TTL}.${await sha(sid)}`;
  const token = `${btoa(payload)}.${await hmac(secret, payload)}`;
  c.header("Cache-Control", "private, no-store");
  return c.json({ token, ttl: TTL });
});

fontRoutes.get("/:family", async (c) => {
  const secret = c.env.FONT_SECRET;
  if (!secret) return c.json({ error: "not_configured" }, 503);
  if (!sameSite(c)) return c.json({ error: "forbidden" }, 403);
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  if (limited(ip, 40)) return c.json({ error: "rate_limited" }, 429);

  const token = c.req.header("X-Font-Token") ?? "";
  const [p64, sig] = token.split(".");
  let payload = "";
  try {
    payload = atob(p64);
  } catch {
    return c.json({ error: "forbidden" }, 403);
  }
  const [exp, sidHash] = payload.split(".");
  const sid = getCookie(c, COOKIE);
  if (!sig || !sid || sig !== (await hmac(secret, payload)) || Number(exp) < Date.now() / 1000 || sidHash !== (await sha(sid)))
    return c.json({ error: "forbidden" }, 403);

  const weight = Number(c.req.query("w") ?? 700);
  const row = await c.env.DB.prepare(
    "select file_key, weights from fonts where source = 'licensed' and is_active = 1 and lower(family) = lower(?)",
  )
    .bind(c.req.param("family"))
    .first<{ file_key: string | null; weights: string }>();
  if (!row?.file_key) return c.json({ error: "not_found" }, 404);
  // The DB key has a "private/" prefix; objects in the PRIVATE bucket don't.
  const base = row.file_key.replace(/^private\//, "");
  const key = JSON.parse(row.weights).includes(weight) ? base.replace(/-\d+\.woff2$/, `-${weight}.woff2`) : base;
  const obj = (await c.env.PRIVATE.get(key)) ?? (await c.env.PRIVATE.get(base));
  if (!obj) return c.json({ error: "not_found" }, 404);

  const bytes = new Uint8Array(await obj.arrayBuffer());
  const mask = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token)));
  for (let i = 0; i < bytes.length; i++) bytes[i] ^= mask[i & 31];
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    },
  });
});
