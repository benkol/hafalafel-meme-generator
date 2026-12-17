import { useEffect, useState } from "react";
import { BarChart3, Copy, ExternalLink, Inbox, LayoutGrid, Lock, Smile, Type } from "lucide-react";
import { Logo, ThemeSwitch } from "../components/AppHeader";
import { linkClick } from "../lib/router";
import { cx } from "../lib/cx";
import { api, errorText } from "./api";
import Queue from "./Queue";
import Templates from "./Templates";
import TemplateEdit from "./TemplateEdit";
import Stickers from "./Stickers";
import Fonts from "./Fonts";
import Analytics from "./Analytics";
import Duplicates from "./Duplicates";

const NAV = [
  ["/admin", "תור אישורים", <Inbox key="q" />],
  ["/admin/templates", "תבניות", <LayoutGrid key="t" />],
  ["/admin/duplicates", "כפולות", <Copy key="d" />],
  ["/admin/stickers", "מדבקות", <Smile key="s" />],
  ["/admin/fonts", "גופנים", <Type key="f" />],
  ["/admin/stats", "נתונים", <BarChart3 key="a" />],
] as const;

export default function AdminApp({ path }: { path: string }) {
  const [me, setMe] = useState<{ email: string; mediaBase: string } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    document.title = "ניהול · מחולל הממים של הפלאפל";
    api<{ email: string; mediaBase: string }>("/me").then(setMe, (e) => setError(errorText(e)));
  }, []);

  const section = path.split("/")[1] || "queue";
  const tm = path.match(/^\/templates\/(new|\d+)$/);

  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-20 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2">
            <Logo />
            <span className="rounded-full bg-surface-2 px-2.5 py-1 text-sm font-medium text-fg-muted">ניהול</span>
          </div>
          <div className="flex items-center gap-2">
            {me && <span className="text-sm text-fg-subtle max-md:hidden" dir="ltr">{me.email}</span>}
            <ThemeSwitch />
          </div>
        </div>
        <nav aria-label="ניהול" className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
          {NAV.map(([href, label, icon]) => {
            const on = (href === "/admin" ? "queue" : href.split("/")[2]) === section;
            return (
              <a
                key={href}
                href={href}
                onClick={linkClick}
                aria-current={on ? "page" : undefined}
                className={cx(
                  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-medium [&>svg]:size-[18px]",
                  on ? "bg-accent-soft text-accent-text" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                {icon}
                {label}
              </a>
            );
          })}
          <a href="/" onClick={linkClick} className="ms-auto inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm text-fg-muted hover:bg-surface-2">
            <ExternalLink className="size-4" aria-hidden />
            לאתר
          </a>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 pb-20">
        {error ? (
          <div className="flex flex-col items-center gap-3 py-20 text-center">
            <Lock className="size-10 text-fg-subtle" aria-hidden />
            <p className="text-lg font-semibold">אין גישה לניהול</p>
            <p className="max-w-md text-fg-muted">{error} הניהול פתוח רק למנהלים, דרך הכניסה של Cloudflare Access.</p>
          </div>
        ) : !me ? (
          <div className="h-60 animate-pulse rounded-lg bg-surface-2" />
        ) : tm ? (
          <TemplateEdit key={tm[1]} id={tm[1] === "new" ? null : Number(tm[1])} mediaBase={me.mediaBase} />
        ) : section === "templates" ? (
          <Templates mediaBase={me.mediaBase} />
        ) : section === "duplicates" ? (
          <Duplicates mediaBase={me.mediaBase} />
        ) : section === "stickers" ? (
          <Stickers />
        ) : section === "fonts" ? (
          <Fonts />
        ) : section === "stats" ? (
          <Analytics mediaBase={me.mediaBase} />
        ) : (
          <Queue />
        )}
      </main>
    </div>
  );
}
