import type { ReactNode } from "react";
import { Moon, Smile, Sun, SunMoon } from "lucide-react";
import { Segmented } from "../ui/Segmented";
import { useTheme, type ThemePref } from "../lib/theme";
import { linkClick } from "../lib/router";

export function Logo() {
  return (
    <a href="/" onClick={linkClick} className="flex min-h-11 items-center gap-2.5 rounded-md">
      <span className="grid size-9 place-items-center rounded-md bg-fg text-bg">
        <Smile className="size-5" aria-hidden />
      </span>
      <span className="font-semibold leading-tight max-sm:hidden">מחולל הממים של הפלאפל</span>
      <span className="font-semibold leading-tight sm:hidden">מחולל הממים</span>
    </a>
  );
}

export function ThemeSwitch() {
  const [theme, setTheme] = useTheme();
  return (
    <Segmented<ThemePref>
      label="ערכת צבעים"
      iconOnly
      value={theme}
      onChange={setTheme}
      options={[
        { value: "light", label: "בהיר", icon: <Sun /> },
        { value: "system", label: "לפי המכשיר", icon: <SunMoon /> },
        { value: "dark", label: "כהה", icon: <Moon /> },
      ]}
    />
  );
}

export function AppHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
        <Logo />
        <div className="flex items-center gap-2">{children}</div>
        <ThemeSwitch />
      </div>
    </header>
  );
}
