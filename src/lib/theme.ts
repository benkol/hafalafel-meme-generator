// Dark mode: follows the device unless the user picks one. Stored in localStorage.
import { useEffect, useState } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "theme";
const store = {
  get: () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: (v: string | null) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } },
};
const media = () => window.matchMedia("(prefers-color-scheme: dark)");

// A host page (e.g. a preview viewer) may set data-theme on <html>; treat it as the device setting.
const systemDark = () => {
  const host = document.documentElement.dataset.theme;
  return host === "dark" || host === "light" ? host === "dark" : media().matches;
};

export function applyTheme(pref: ThemePref) {
  const dark = pref === "dark" || (pref === "system" && systemDark());
  document.documentElement.classList.toggle("dark", dark);
}

export function useTheme() {
  const [pref, setPref] = useState<ThemePref>(() => (store.get() as ThemePref) || "system");
  useEffect(() => {
    applyTheme(pref);
    store.set(pref === "system" ? null : pref);
    const mq = media();
    const onChange = () => pref === "system" && applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);
  return [pref, setPref] as const;
}
