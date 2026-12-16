// Cloudflare Turnstile check for public submissions.
import type { Context } from "hono";
import type { App } from "./index";

export async function turnstileOk(c: Context<App>, token: string | null) {
  const secret = c.env.TURNSTILE_SECRET;
  if (!secret) return false;
  if (secret === "dev-skip") return /^(localhost|127\.0\.0\.1)$/.test(new URL(c.req.url).hostname);
  if (!token) return false;
  const body = new FormData();
  body.append("secret", secret);
  body.append("response", token);
  const ip = c.req.header("CF-Connecting-IP");
  if (ip) body.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const d = (await r.json()) as { success?: boolean };
    return !!d.success;
  } catch {
    return false;
  }
}
