import { useEffect, useMemo } from "react";
import { ExternalLink, Heart, Wand2 } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../ui/Button";
import { TemplateCard } from "../ui/TemplateCard";
import { fullUrl, normalize, thumbUrl, titleOf, useCatalog, type Template } from "../lib/catalog";
import { favourites } from "../lib/local";
import { linkClick, navigate } from "../lib/router";
import { cx } from "../lib/cx";

/** /t/<slug>: the page Google and WhatsApp show for a template. */
export default function TemplatePage({ slug }: { slug: string }) {
  const { data, error } = useCatalog();
  const t = data?.bySlug.get(slug);
  const favs = favourites.use();

  const related = useMemo(() => {
    if (!data || !t) return [];
    const words = new Set(normalize(`${t.he ?? ""} ${t.en ?? ""}`).split(" ").filter((w) => w.length > 2));
    const score = (o: Template) => {
      const s = normalize(`${o.he ?? ""} ${o.en ?? ""}`).split(" ");
      return s.filter((w) => words.has(w)).length * 10 + (o.origin === t.origin ? 1 : 0);
    };
    return data.templates
      .filter((o) => o.id !== t.id)
      .map((o, i) => ({ o, s: score(o), i }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, 12)
      .map((x) => x.o);
  }, [data, t]);

  useEffect(() => {
    if (t) document.title = `${titleOf(t)} · מחולל הממים של הפלאפל`;
  }, [t]);

  if (error || (data && !t))
    return (
      <div className="min-h-dvh bg-bg">
        <AppHeader />
        <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
          <h1 className="text-xl font-semibold">{error ? "לא הצלחנו לטעון את התבנית" : "התבנית לא נמצאה"}</h1>
          <Button variant="primary" onClick={() => navigate("/")}>
            לכל התבניות
          </Button>
        </main>
      </div>
    );

  const fav = t ? favs.includes(t.id) : false;
  return (
    <div className="min-h-dvh bg-bg">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-6">
        {!data || !t ? (
          <div className="aspect-video animate-pulse rounded-lg bg-surface-2" />
        ) : (
          <>
            <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start">
              <div className="grid place-items-center overflow-hidden rounded-lg border border-border bg-canvas">
                <img
                  src={fullUrl(data, t)}
                  alt={titleOf(t)}
                  width={t.w}
                  height={t.h}
                  className="max-h-[70dvh] w-auto max-w-full object-contain"
                />
              </div>
              <div className="flex flex-col gap-4">
                <div>
                  <h1 className="text-2xl font-bold">{titleOf(t)}</h1>
                  {t.he && t.en && (
                    <p className="mt-1 text-fg-muted" dir="auto">
                      {t.en}
                    </p>
                  )}
                </div>
                {t.desc && <p className="text-base">{t.desc}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" size="lg" icon={<Wand2 />} onClick={() => navigate(`/edit/${encodeURIComponent(t.slug)}`)}>
                    צרו מם
                  </Button>
                  <Button size="lg" icon={<Heart className={cx(fav && "fill-current")} />} aria-pressed={fav} onClick={() => favourites.toggle(t.id)}>
                    {fav ? "במועדפים" : "למועדפים"}
                  </Button>
                </div>
                {t.info && (
                  <a
                    href={t.info}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex min-h-11 items-center gap-1.5 self-start text-accent-text hover:underline"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                    מה המקור של המם?
                  </a>
                )}
              </div>
            </div>
            {related.length > 0 && (
              <section className="mt-10">
                <h2 className="mb-3 text-xl font-semibold">תבניות דומות</h2>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 lg:grid-cols-6">
                  {related.map((o) => (
                    <TemplateCard key={o.id} href={`/t/${encodeURIComponent(o.slug)}`} onClick={linkClick} thumb={thumbUrl(data, o)} title={titleOf(o)} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
