import { useEffect, useRef, useState } from "react";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  remove: (id: string) => void;
  reset: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let config: Promise<{ turnstileSiteKey: string }> | null = null;
const loadConfig = () =>
  (config ??= fetch("/api/config")
    .then((r) => r.json())
    .catch(() => ({ turnstileSiteKey: "" })));

let script: Promise<void> | null = null;
const loadScript = () =>
  (script ??= new Promise<void>((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    s.onload = () => res();
    s.onerror = () => ((script = null), rej(new Error("turnstile")));
    document.head.append(s);
  }));

/** Cloudflare's "are you human" check. Calls onToken with a token, or "" when it expires. */
export function Turnstile({ onToken }: { onToken: (t: string) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const cb = useRef(onToken);
  cb.current = onToken;

  useEffect(() => {
    let id: string | null = null;
    let live = true;
    (async () => {
      const { turnstileSiteKey } = await loadConfig();
      // Local development without a key: the server skips the check on localhost.
      if (!turnstileSiteKey) return cb.current("dev");
      try {
        await loadScript();
      } catch {
        if (live) setFailed(true);
        return;
      }
      if (!live || !el.current || !window.turnstile) return;
      id = window.turnstile.render(el.current, {
        sitekey: turnstileSiteKey,
        language: "he",
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        callback: (t: string) => cb.current(t),
        "expired-callback": () => cb.current(""),
        "error-callback": () => cb.current(""),
      });
    })();
    return () => {
      live = false;
      if (id) window.turnstile?.remove(id);
    };
  }, []);

  return (
    <div>
      <div ref={el} />
      {failed && <p className="text-sm text-danger-text">בדיקת האבטחה לא נטענה. רעננו את הדף ונסו שוב.</p>}
    </div>
  );
}
