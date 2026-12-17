import { useEffect, useMemo, useState } from "react";
import { linkClick } from "../lib/router";
import { cx } from "../lib/cx";
import { Segmented } from "../ui/Segmented";
import { useToast } from "../ui/Toast";
import { api, errorText, imageUrl, thumbKey } from "./api";
import { Empty, PageTitle } from "./ui";

type Range = "7" | "30" | "90";
type Metric = "visits" | "opens" | "downloads" | "shares" | "searches";
type Day = { day: string } & Record<Metric | "misses", number>;
type Stats = {
  days: number; from: string; ready: boolean; mediaBase: string;
  usage: Array<{ day: string; opens: number; downloads: number; shares: number }>;
  site: Array<{ day: string; visits: number }>;
  searchDays: Array<{ day: string; searches: number; misses: number }>;
  top: Array<{ id: number; slug: string; he: string | null; en: string | null; key: string; opens: number; downloads: number; shares: number }>;
  searches: Array<{ q: string; n: number; misses: number }>;
  misses: Array<{ q: string; n: number; last: string }>;
};

const METRICS: Array<{ value: Metric; label: string }> = [
  { value: "visits", label: "ביקורים" },
  { value: "opens", label: "פתיחות" },
  { value: "downloads", label: "הורדות" },
  { value: "shares", label: "שיתופים" },
  { value: "searches", label: "חיפושים" },
];
const fmt = (n: number) => n.toLocaleString("he-IL");
const dayLabel = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", timeZone: "UTC" });

// Searches are stored normalized (final letters folded: "קיימ"); show them with proper final letters.
const FINAL: Record<string, string> = { כ: "ך", מ: "ם", נ: "ן", פ: "ף", צ: "ץ" };
const pretty = (q: string) => q.replace(/(?<=[\u05D0-\u05EA])[כמנפצ](?=\s|$)/g, (ch) => FINAL[ch]);

// Kept while moving between admin pages.
const saved = { range: "30" as Range, metric: "visits" as Metric };

export default function Analytics({ mediaBase }: { mediaBase: string }) {
  const toast = useToast();
  const [range, setRange] = useState<Range>(saved.range);
  const [metric, setMetric] = useState<Metric>(saved.metric);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    Object.assign(saved, { range, metric });
  }, [range, metric]);
  useEffect(() => {
    setStats(null);
    api<Stats>(`/stats?days=${range}`).then(setStats, (e) => toast(errorText(e), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  // One row per day in the range, zeros where nothing happened.
  const days = useMemo<Day[]>(() => {
    if (!stats) return [];
    const by = new Map<string, Day>();
    const start = Date.parse(`${stats.from}T00:00:00Z`);
    for (let i = 0; i < stats.days; i++) {
      const day = new Date(start + i * 86400_000).toISOString().slice(0, 10);
      by.set(day, { day, visits: 0, opens: 0, downloads: 0, shares: 0, searches: 0, misses: 0 });
    }
    for (const r of [...stats.usage, ...stats.site, ...stats.searchDays]) {
      const d = by.get(r.day);
      if (d) for (const [k, v] of Object.entries(r)) if (k !== "day") (d as Record<string, number | string>)[k] = Number(v) || 0;
    }
    return [...by.values()];
  }, [stats]);

  const total = (m: Metric | "misses") => days.reduce((s, d) => s + d[m], 0);
  const searches = total("searches");

  return (
    <>
      <PageTitle title="נתונים">
        <Segmented
          label="טווח"
          value={range}
          onChange={setRange}
          options={[
            { value: "7", label: "7 ימים" },
            { value: "30", label: "30 יום" },
            { value: "90", label: "90 יום" },
          ]}
        />
      </PageTitle>
      <p className="-mt-2 mb-4 text-sm text-fg-muted">
        ספירות יומיות בלבד, בלי עוגיות ובלי מידע מזהה. כל דפדפן נספר פעם אחת ביום לכל פעולה. התאריכים לפי UTC.
      </p>

      {!stats ? (
        <div className="h-96 animate-pulse rounded-lg bg-surface-2" />
      ) : (
        <div className="flex flex-col gap-6">
          {!stats.ready && (
            <p className="rounded-lg border border-accent bg-accent-soft p-3 text-sm text-accent-text">
              ספירת ביקורים וחיפושים תתחיל אחרי הרצת עדכון מסד הנתונים (npm run db:migrate). השימוש בתבניות כבר נספר.
            </p>
          )}

          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Tile label="ביקורים" value={fmt(total("visits"))} />
            <Tile label="פתיחות תבנית" value={fmt(total("opens"))} />
            <Tile label="הורדות" value={fmt(total("downloads"))} />
            <Tile label="שיתופים" value={fmt(total("shares"))} />
            <Tile label="חיפושים" value={fmt(searches)} />
            <Tile label="חיפושים בלי תוצאות" value={searches ? `${Math.round((total("misses") / searches) * 100)}%` : "—"} />
          </dl>

          <section className="rounded-lg border border-border bg-surface p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">לפי יום</h2>
              <div className="max-w-full overflow-x-auto">
                <Segmented label="מדד" value={metric} onChange={setMetric} options={METRICS} />
              </div>
            </div>
            <DailyBars days={days} metric={metric} label={METRICS.find((m) => m.value === metric)!.label} />
          </section>

          <section>
            <h2 className="mb-2 font-semibold">התבניות הפופולריות</h2>
            {!stats.top.length ? (
              <Empty>עוד אין שימוש בתבניות בטווח הזה.</Empty>
            ) : (
              <ol className="overflow-hidden rounded-lg border border-border bg-surface">
                {stats.top.map((t, i) => (
                  <li key={t.id} className="border-b border-border last:border-b-0">
                    <a href={`/admin/templates/${t.id}`} onClick={linkClick} className="flex items-center gap-3 px-3 py-2 hover:bg-surface-2">
                      <span className="w-6 shrink-0 text-center text-sm text-fg-subtle tabular-nums">{i + 1}</span>
                      <img src={imageUrl(mediaBase || stats.mediaBase, thumbKey(t.key))} alt="" loading="lazy" className="size-12 shrink-0 rounded-md bg-surface-2 object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{t.he || t.en || t.slug}</div>
                        {t.he && t.en && <div className="truncate text-sm text-fg-muted" dir="auto">{t.en}</div>}
                      </div>
                      <div className="shrink-0 text-end text-sm tabular-nums">
                        <div className="font-medium">{fmt(t.opens)} פתיחות</div>
                        <div className="text-fg-subtle">
                          {fmt(t.downloads)} הורדות · {fmt(t.shares)} שיתופים
                        </div>
                      </div>
                    </a>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <QueryList
              title="חיפושים בלי תוצאות"
              hint="רעיונות לתבניות חדשות, או מילים שכדאי להוסיף ככינוי לתבנית קיימת."
              rows={stats.misses.map((r) => ({ q: r.q, n: r.n }))}
              unit="פעמים"
              empty={stats.ready ? "אין חיפושים בלי תוצאות בטווח הזה." : "יתחיל להיספר אחרי עדכון מסד הנתונים."}
            />
            <QueryList
              title="החיפושים הנפוצים"
              rows={stats.searches.map((r) => ({ q: r.q, n: r.n, miss: r.misses > 0 && r.misses === r.n }))}
              unit="חיפושים"
              empty={stats.ready ? "עוד אין חיפושים בטווח הזה." : "יתחיל להיספר אחרי עדכון מסד הנתונים."}
            />
          </div>
        </div>
      )}
    </>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface p-3">
      <dt className="text-sm text-fg-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/** One series, one bar per day. Hover or focus a day for its number; "טבלה" shows every value. */
function DailyBars({ days, metric, label }: { days: Day[]; metric: Metric; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...days.map((d) => d[metric]));
  const h = hover != null ? days[hover] : null;

  return (
    <div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-border" />
        <span className="absolute -top-2.5 start-0 bg-surface pe-1 text-xs text-fg-subtle tabular-nums">{fmt(max)}</span>
        <div
          className="flex h-48 items-end border-b border-border-strong"
          onMouseLeave={() => setHover(null)}
          role="img"
          aria-label={`${label} לפי יום`}
        >
          {days.map((d, i) => (
            <div
              key={d.day}
              className="flex h-full min-w-0 flex-1 cursor-default items-end justify-center px-[1px]"
              onMouseEnter={() => setHover(i)}
            >
              <div
                className={cx("w-full max-w-4 rounded-t-[4px] transition-colors", hover === i ? "bg-accent-hover" : "bg-accent")}
                style={{ height: d[metric] ? `${Math.max(2, (d[metric] / max) * 100)}%` : 0 }}
              />
            </div>
          ))}
        </div>
        {h && hover != null && (
          <div
            className="pointer-events-none absolute top-2 z-10 rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm whitespace-nowrap shadow-[var(--elevation-overlay)]"
            style={{ insetInlineStart: `clamp(0px, calc(${((hover + 0.5) / days.length) * 100}% - 3.5rem), calc(100% - 7rem))` }}
          >
            <div className="text-fg-muted">{dayLabel(h.day)}</div>
            <div className="font-semibold tabular-nums">
              {fmt(h[metric])} {label}
            </div>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-fg-subtle">
        <span>{days[0] && dayLabel(days[0].day)}</span>
        <span>{days.at(-1) && dayLabel(days.at(-1)!.day)}</span>
      </div>
      <button type="button" onClick={() => setTable((t) => !t)} className="mt-2 cursor-pointer text-sm text-accent-text underline-offset-2 hover:underline">
        {table ? "הסתרת הטבלה" : "טבלה"}
      </button>
      {table && (
        <div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-border">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-surface-2 text-fg-muted">
              <tr>
                <th className="px-2 py-1.5 text-start font-medium">יום</th>
                {METRICS.map((m) => (
                  <th key={m.value} className="px-2 py-1.5 text-start font-medium">{m.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day} className="border-t border-border">
                  <td className="px-2 py-1">{dayLabel(d.day)}</td>
                  {METRICS.map((m) => (
                    <td key={m.value} className="px-2 py-1">{fmt(d[m.value])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function QueryList({ title, hint, rows, unit, empty }: { title: string; hint?: string; rows: Array<{ q: string; n: number; miss?: boolean }>; unit: string; empty: string }) {
  return (
    <section>
      <h2 className="font-semibold">{title}</h2>
      {hint && <p className="text-sm text-fg-muted">{hint}</p>}
      <div className="mt-2">
        {!rows.length ? (
          <Empty>{empty}</Empty>
        ) : (
          <ul className="overflow-hidden rounded-lg border border-border bg-surface">
            {rows.map((r) => (
              <li key={r.q} className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0">
                <span className="min-w-0 flex-1 truncate font-medium" dir="auto">{pretty(r.q)}</span>
                {r.miss && <span className="shrink-0 rounded-full bg-danger-soft px-2 text-xs text-danger-text">בלי תוצאות</span>}
                <span className="shrink-0 text-sm text-fg-muted tabular-nums">
                  {fmt(r.n)} {unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
