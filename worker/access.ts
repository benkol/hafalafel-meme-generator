// Admin sign-in is Cloudflare Access: Access sits in front of /admin and /api/admin, signs people in
// (Google or one-time email code) and only lets listed emails through. The Worker still checks the
// signed token Access adds to every request, so the admin API can't be reached around Access.
import type { MiddlewareHandler } from "hono";
import type { App } from "./index";

type Jwk = JsonWebKey & { kid: string };
let certs: { at: number; keys: Jwk[] } | null = null;

const b64urlDecode = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

async function getKeys(team: string, force = false) {
  if (!force && certs && Date.now() - certs.at < 3600_000) return certs.keys;
  const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!r.ok) throw new Error("certs");
  const { keys } = (await r.json()) as { keys: Jwk[] };
  certs = { at: Date.now(), keys };
  return keys;
}

async function verify(token: string, team: string, aud: string): Promise<string | null> {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h))) as { kid?: string; alg?: string };
  if (header.alg !== "RS256") return null;
  let jwk = (await getKeys(team)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await getKeys(team, true)).find((k) => k.kid === header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlDecode(s), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  const claims = JSON.parse(new TextDecoder().decode(b64urlDecode(p))) as { aud?: string | string[]; exp?: number; email?: string; iss?: string };
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!auds.includes(aud) || !claims.exp || claims.exp < Date.now() / 1000 || claims.iss !== `https://${team}`) return null;
  return claims.email ?? null;
}

const isLocal = (url: string) => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(url).hostname);

export const requireAdmin: MiddlewareHandler<App> = async (c, next) => {
  // Local dev has no Access in front; the dev server only answers on localhost.
  if (isLocal(c.req.url)) {
    c.set("adminEmail", "dev@localhost");
    return next();
  }
  const team = c.env.ACCESS_TEAM_DOMAIN;
  const aud = c.env.ACCESS_AUD;
  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!team || !aud || !token) return c.json({ error: "unauthorized" }, 401);
  let email: string | null = null;
  try {
    email = await verify(token, team, aud);
  } catch {
    return c.json({ error: "auth_unavailable" }, 503);
  }
  if (!email) return c.json({ error: "unauthorized" }, 401);
  c.set("adminEmail", email);
  await next();
};
