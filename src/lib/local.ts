// Favourites and recently used templates live in the browser only (no accounts).
import { useEffect, useState, useSyncExternalStore } from "react";

function store(key: string, max: number) {
  let value: number[] = read();
  const listeners = new Set<() => void>();
  function read(): number[] {
    try {
      const v = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(v) ? v.filter(Number.isInteger) : [];
    } catch {
      return [];
    }
  }
  function write(v: number[]) {
    value = v.slice(0, max);
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage blocked or full */
    }
    listeners.forEach((l) => l());
  }
  window.addEventListener("storage", (e) => e.key === key && ((value = read()), listeners.forEach((l) => l())));
  const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
  return {
    get: () => value,
    use: () => useSyncExternalStore(subscribe, () => value),
    toggle: (id: number) => write(value.includes(id) ? value.filter((x) => x !== id) : [id, ...value]),
    push: (id: number) => write([id, ...value.filter((x) => x !== id)]),
  };
}

export const favourites = store("favourites", 500);
export const recents = store("recents", 60);

/** Count an open/download/share at most once per template per day from this browser. */
export function track(id: number | undefined, e: "open" | "download" | "share") {
  if (!id) return;
  const day = new Date().toISOString().slice(0, 10);
  const k = `tr:${day}`;
  let seen: string[] = [];
  try {
    seen = JSON.parse(localStorage.getItem(k) || "[]");
  } catch {
    /* ignore */
  }
  const tag = `${e}:${id}`;
  if (seen.includes(tag)) return;
  seen.push(tag);
  try {
    localStorage.setItem(k, JSON.stringify(seen.slice(-300)));
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith("tr:") && key !== k) localStorage.removeItem(key);
    }
  } catch {
    /* ignore */
  }
  const body = JSON.stringify({ id, e });
  if (!navigator.sendBeacon?.("/api/track", new Blob([body], { type: "application/json" })))
    fetch("/api/track", { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
}

/** Simple debounce for the search box. */
export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
