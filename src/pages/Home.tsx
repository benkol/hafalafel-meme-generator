import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Lightbulb, Plus, RefreshCw, Search, X } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { ImageSourceSheet } from "../components/ImageSourceSheet";
import { Chip } from "../ui/Chip";
import { Button, IconButton } from "../ui/Button";
import { TemplateCard } from "../ui/TemplateCard";
import { useToast } from "../ui/Toast";
import { search, thumbUrl, titleOf, useCatalog, type Template } from "../lib/catalog";
import { favourites, recents, trackSearch, useDebounced } from "../lib/local";
import { blobFromPaste, setPendingImage } from "../lib/images";
import { linkClick, navigate } from "../lib/router";

type Filter = "all" | "new" | "il" | "intl" | "fav" | "recent";
const FILTERS: Array<[Filter, string]> = [
  ["all", "הכל"],
  ["new", "חדשים"],
  ["il", "ישראלי"],
  ["intl", "עולמי"],
  ["fav", "מועדפים"],
  ["recent", "שימשתי לאחרונה"],
];
const PAGE = 60;

// Kept between visits so "back" from the editor returns to the same search and scroll position.
const saved = { query: "", filter: "all" as Filter, count: PAGE, scroll: 0 };

export default function Home() {
  const { data, error, retry } = useCatalog();
  const toast = useToast();
  const [query, setQuery] = useState(saved.query);
  const [filter, setFilter] = useState<Filter>(saved.filter);
  const [count, setCount] = useState(saved.count);
  const [ownOpen, setOwnOpen] = useState(false);
  const favs = favourites.use();
  const recent = recents.use();
  const q = useDebounced(query, 250);
  const active = q.trim().length >= 2 ? q : "";

  const list = useMemo(() => {
    if (!data) return [];
    let l: Template[] = data.templates;
    if (filter === "il" || filter === "intl") l = l.filter((t) => t.origin === filter);
    else if (filter === "new") l = [...l].sort((a, b) => b.id - a.id);
    else if (filter === "fav") l = [...new Set(favs.map((id) => data.byId.get(id)))].filter((t): t is Template => !!t);
    else if (filter === "recent") l = [...new Set(recent.map((id) => data.byId.get(id)))].filter((t): t is Template => !!t);
    return search(l, active);
  }, [data, filter, active, favs, recent]);

  // Count a search once the person stops typing (whole catalog only, so filters don't look like misses).
  useEffect(() => {
    if (!data || !active || (filter !== "all" && filter !== "new")) return;
    const t = setTimeout(() => trackSearch(active, list.length), 1500);
    return () => clearTimeout(t);
  }, [data, active, filter, list.length]);

  // Reset paging when the result set changes (but not on first render, to keep the restored count).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    setCount(PAGE);
  }, [filter, active]);

  useEffect(() => {
    Object.assign(saved, { query, filter, count });
  }, [query, filter, count]);

  // Restore scroll once the grid is there; remember it on the way out.
  useLayoutEffect(() => {
    if (data && saved.scroll) window.scrollTo(0, saved.scroll);
    return () => void (saved.scroll = window.scrollY);
  }, [data]);

  // Infinite scroll.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setCount((c) => c + PAGE), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [data, list.length]);

  // Paste an image anywhere to start a meme from it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea")) return;
      const b = blobFromPaste(e);
      if (b) openOwn(b);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  function openOwn(b: Blob) {
    setPendingImage(b);
    setOwnOpen(false);
    navigate("/edit");
  }

  useEffect(() => {
    document.title = "מחולל הממים של הפלאפל";
  }, []);

  const shown = list.slice(0, count);
  const empty =
    filter === "fav" && !active
      ? "עוד אין מועדפים. לחצו על הלב בתבנית כדי לשמור אותה כאן."
      : filter === "recent" && !active
        ? "תבניות שתפתחו יופיעו כאן."
        : `לא מצאנו תבנית עבור "${q}". נסו מילה אחרת, או התחילו מתמונה משלכם.`;

  return (
    <div className="min-h-dvh bg-bg">
      <AppHeader>
        <a
          href="/submit"
          onClick={linkClick}
          className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-fg-muted hover:bg-surface-2 hover:text-fg"
        >
          <Lightbulb className="size-5" aria-hidden />
          <span className="max-sm:sr-only">הצעת תבנית</span>
        </a>
      </AppHeader>
      <div className="sticky top-16 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 pt-3 pb-2">
          <div className="flex h-12 items-center gap-2 rounded-md border border-border bg-surface-2 ps-3 transition-colors focus-within:border-accent focus-within:bg-surface">
            <Search className="size-5 shrink-0 text-fg-subtle" aria-hidden />
            <input
              type="search"
              aria-label="חיפוש תבנית"
              placeholder="חיפוש תבנית, למשל ״ביבי״ או ״drake״"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              enterKeyHint="search"
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-subtle [&::-webkit-search-cancel-button]:hidden"
            />
            {query && <IconButton label="ניקוי החיפוש" icon={<X />} onClick={() => setQuery("")} />}
          </div>
          <div role="toolbar" aria-label="סינון" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
            {FILTERS.map(([k, label]) => (
              <Chip key={k} selected={filter === k} onClick={() => setFilter(k)}>
                {label}
              </Chip>
            ))}
          </div>
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 pt-4 pb-16">
        <h1 className="sr-only">תבניות ממים</h1>
        {error ? (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-fg-muted">לא הצלחנו לטעון את התבניות.</p>
            <Button icon={<RefreshCw />} onClick={retry}>
              ניסיון נוסף
            </Button>
          </div>
        ) : (
          <>
            {data && active && (
              <p className="mb-3 text-sm text-fg-muted" aria-live="polite">
                {list.length ? `${list.length.toLocaleString("he-IL")} תבניות` : ""}
              </p>
            )}
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
              <button
                type="button"
                onClick={() => setOwnOpen(true)}
                className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-surface p-2 text-center text-sm font-medium text-fg-muted transition-colors hover:border-accent hover:text-fg"
              >
                <Plus className="size-6" aria-hidden />
                תמונה משלכם
              </button>
              {data
                ? shown.map((t, i) => (
                    <TemplateCard
                      key={t.id}
                      href={`/edit/${encodeURIComponent(t.slug)}`}
                      infoHref={`/t/${encodeURIComponent(t.slug)}`}
                      onClick={linkClick}
                      thumb={thumbUrl(data, t)}
                      title={titleOf(t)}
                      eager={i < 12}
                      favourite={favs.includes(t.id)}
                      onFavourite={() => {
                        const was = favs.includes(t.id);
                        favourites.toggle(t.id);
                        toast(was ? "הוסר מהמועדפים" : "נשמר במועדפים");
                      }}
                    />
                  ))
                : Array.from({ length: 17 }, (_, i) => (
                    <div key={i} className="overflow-hidden rounded-lg border border-border bg-surface" aria-hidden>
                      <div className="aspect-square animate-pulse bg-surface-2" />
                      <div className="m-2.5 h-4 w-2/3 rounded bg-surface-2" />
                    </div>
                  ))}
            </div>
            {data && !list.length && <p className="py-16 text-center text-fg-muted">{empty}</p>}
            {data && count < list.length && <div ref={sentinel} className="h-10" />}
          </>
        )}
      </main>

      <ImageSourceSheet open={ownOpen} onClose={() => setOwnOpen(false)} onImage={openOwn} />
    </div>
  );
}
