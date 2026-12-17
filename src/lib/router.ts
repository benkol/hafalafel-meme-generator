// Tiny History API router: the app has only a handful of routes, so no router library.
import { useSyncExternalStore, type MouseEvent } from "react";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());
window.addEventListener("popstate", notify);

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  if (to === location.pathname + location.search) return;
  history[opts.replace ? "replaceState" : "pushState"](null, "", to);
  if (!opts.replace) window.scrollTo(0, 0);
  notify();
}

const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));
export const useLocation = () => useSyncExternalStore(subscribe, () => location.pathname + location.search);

/** Use on <a href> so normal clicks stay in the app but Ctrl/middle-click still open a new tab. */
export function linkClick(e: MouseEvent<HTMLAnchorElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const href = e.currentTarget.getAttribute("href");
  if (!href || !href.startsWith("/")) return;
  e.preventDefault();
  navigate(href);
}

export type Route =
  | { name: "home" }
  | { name: "template"; slug: string }
  | { name: "edit"; slug?: string }
  | { name: "meme"; code: string }
  | { name: "design" }
  | { name: "submit" }
  | { name: "admin"; path: string }
  | { name: "notfound" };

export function matchRoute(path: string): Route {
  // the single-file design preview (npm run build:preview) always shows the design page
  if (import.meta.env.VITE_DESIGN_PREVIEW) return { name: "design" };
  const p = path.split("?")[0].replace(/\/+$/, "") || "/";
  if (p === "/") return { name: "home" };
  if (p === "/design") return { name: "design" };
  if (p === "/edit") return { name: "edit" };
  if (p === "/submit") return { name: "submit" };
  if (p === "/admin" || p.startsWith("/admin/")) return { name: "admin", path: p.slice("/admin".length) || "/" };
  let m = p.match(/^\/t\/([^/]+)$/);
  if (m) return { name: "template", slug: decodeURIComponent(m[1]) };
  m = p.match(/^\/m\/([^/]+)$/);
  if (m) return { name: "meme", code: decodeURIComponent(m[1]) };
  m = p.match(/^\/edit\/([^/]+)$/);
  if (m) return { name: "edit", slug: decodeURIComponent(m[1]) };
  return { name: "notfound" };
}
