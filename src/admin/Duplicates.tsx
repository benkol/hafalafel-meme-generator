import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Check, ExternalLink, Merge, Star, X } from "lucide-react";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { useToast } from "../ui/Toast";
import { linkClick } from "../lib/router";
import { cx } from "../lib/cx";
import { api, errorText, imageUrl, thumbKey } from "./api";
import { Badge, Confirm, Empty, PageTitle } from "./ui";

type Dup = {
  id: number; slug: string; he: string | null; en: string | null; key: string; w: number; h: number; featured: number; origin: string;
  desc: string | null; info: string | null; created: number; opens: number; downloads: number; shares: number; lastUsed: number | null;
};
type Group = { best: number; pairs: [number, number, number][]; templates: Dup[] };
type Data = { mediaBase: string; max: number; groups: Group[]; dismissedHidden: number };

// How many of the 64 image-fingerprint bits may differ. The migration flagged pairs at 4.
const LEVELS: Array<[number, string]> = [
  [2, "כמעט זהות"],
  [4, "דומות מאוד"],
  [6, "דומות"],
  [8, "קצת דומות"],
];
const PAGE = 20;
type Field = "he" | "en" | "desc" | "info";
const FIELDS: Array<[Field, string]> = [
  ["he", "שם בעברית"],
  ["en", "שם באנגלית"],
  ["desc", "תיאור"],
  ["info", "קישור למקור"],
];
const API_FIELD: Record<Field, string> = { he: "titleHe", en: "titleEn", desc: "desc", info: "info" };
let savedMax = 4;

const score = (t: Dup) => t.opens + t.downloads * 3 + t.shares * 3;
/** Suggest keeping the most used one; then the bigger image; then the older id. */
const suggestKeep = (ts: Dup[]) =>
  [...ts].sort((a, b) => score(b) - score(a) || b.w * b.h - a.w * a.h || (Number(!!b.desc) - Number(!!a.desc)) || a.id - b.id)[0].id;

export default function Duplicates({ mediaBase }: { mediaBase: string }) {
  const toast = useToast();
  const [max, setMax] = useState(savedMax);
  const [data, setData] = useState<Data | null>(null);
  const [count, setCount] = useState(PAGE);
  const [done, setDone] = useState(0);

  useEffect(() => {
    savedMax = max;
    setData(null);
    setCount(PAGE);
    api<Data>(`/duplicates?max=${max}`).then(setData, (e) => toast(errorText(e), "error"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max]);

  const remove = (g: Group) => {
    setData((d) => (d ? { ...d, groups: d.groups.filter((x) => x !== g) } : d));
    setDone((n) => n + 1);
  };

  return (
    <>
      <PageTitle title="תבניות כפולות" />
      <p className="mb-3 max-w-2xl text-fg-muted">
        תבניות שהתמונה שלהן כמעט זהה. בכל קבוצה בוחרים איזו תבנית נשארת ואילו מתמזגות לתוכה. תבנית שמוזגה מוסתרת (לא נמחקת), השמות שלה
        הופכים למילות חיפוש של זו שנשארת, הסטטיסטיקה עוברת אליה, וקישורים ישנים ומועדפים מובילים אליה.
      </p>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
        {LEVELS.map(([n, label]) => (
          <Chip key={n} selected={max === n} onClick={() => setMax(n)}>
            {label}
          </Chip>
        ))}
      </div>

      {!data ? (
        <div className="mt-4 h-60 animate-pulse rounded-lg bg-surface-2" />
      ) : !data.groups.length ? (
        <div className="mt-4">
          <Empty>{done ? "סיימת את כל הקבוצות ברמה הזו." : "לא נמצאו תבניות כפולות ברמה הזו."}</Empty>
        </div>
      ) : (
        <>
          <p className="my-3 text-sm text-fg-muted">
            {data.groups.length.toLocaleString("he-IL")} קבוצות
            {data.dismissedHidden > 0 && ` · ${data.dismissedHidden.toLocaleString("he-IL")} זוגות שסומנו "לא כפולות" לא מוצגים`}
          </p>
          <div className="flex flex-col gap-4">
            {data.groups.slice(0, count).map((g) => (
              <GroupCard key={g.templates.map((t) => t.id).join("-")} group={g} mediaBase={data.mediaBase || mediaBase} onDone={() => remove(g)} />
            ))}
          </div>
          {count < data.groups.length && (
            <div className="mt-4 flex justify-center">
              <Button onClick={() => setCount((c) => c + PAGE)}>הצגת עוד</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

function GroupCard({ group, mediaBase, onDone }: { group: Group; mediaBase: string; onDone: () => void }) {
  const toast = useToast();
  const ids = group.templates.map((t) => t.id);
  const [keep, setKeep] = useState(() => suggestKeep(group.templates));
  const [merge, setMerge] = useState<Set<number>>(() => new Set(ids));
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const drop = ids.filter((id) => id !== keep && merge.has(id));
  const keepT = group.templates.find((t) => t.id === keep)!;
  // Name, description and link for the template that stays: its own, or copied from one being merged into it.
  const [pick, setPick] = useState<Partial<Record<Field, number>>>({});
  useEffect(() => setPick({}), [keep]);
  const sources = [keepT, ...group.templates.filter((t) => drop.includes(t.id))];
  const choices = FIELDS.map(([field, label]) => {
    const seen = new Set<string>();
    const opts = sources.filter((t) => {
      const v = t[field]?.trim();
      if (!v || seen.has(v)) return false;
      seen.add(v);
      return true;
    });
    // Worth asking only when a merged template has something the kept one doesn't.
    return { field, label, opts, show: opts.some((t) => t.id !== keep) };
  }).filter((x) => x.show);
  // Default: the kept template's own value; if it has none, the first one found (the merge fills empty fields anyway).
  const fromId = (field: Field) => {
    const id = pick[field];
    if (id !== undefined && sources.some((t) => t.id === id)) return id;
    return keepT[field]?.trim() ? keep : sources.find((t) => t[field]?.trim())?.id ?? keep;
  };
  const fields = Object.fromEntries(
    FIELDS.filter(([field]) => fromId(field) !== keep).map(([field]) => [API_FIELD[field], group.templates.find((t) => t.id === fromId(field))![field]]),
  );
  const name = (t: Dup) => t.he || t.en || t.slug;
  // Distance of each template's image to the one that stays (only for direct pairs).
  const dist = useMemo(() => {
    const m = new Map<number, number>();
    for (const [a, b, d] of group.pairs) {
      if (a === keep) m.set(b, d);
      if (b === keep) m.set(a, d);
    }
    return m;
  }, [group.pairs, keep]);

  const toggle = (id: number) =>
    setMerge((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const doMerge = async () => {
    setConfirm(false);
    setBusy(true);
    try {
      await api("/duplicates/merge", { method: "POST", json: { keep, drop, fields } });
      // Ones left out on purpose: don't suggest them with these templates again.
      const left = new Set(ids.filter((id) => id !== keep && !merge.has(id)));
      const pairs = group.pairs.filter(([a, b]) => left.has(a) !== left.has(b)).map(([a, b]) => [a, b]);
      if (pairs.length) await api("/duplicates/dismiss", { method: "POST", json: { pairs } });
      toast(`מוזגו ${drop.length} לתוך "${name(keepT)}"`);
      onDone();
    } catch (e) {
      toast(errorText(e), "error");
      setBusy(false);
    }
  };

  const dismiss = async () => {
    setBusy(true);
    try {
      await api("/duplicates/dismiss", { method: "POST", json: { pairs: group.pairs.map(([a, b]) => [a, b]) } });
      toast("סומן: לא כפולות");
      onDone();
    } catch (e) {
      toast(errorText(e), "error");
      setBusy(false);
    }
  };

  return (
    <section className="rounded-lg border border-border bg-surface p-3 sm:p-4" aria-label={`קבוצה: ${group.templates.map(name).join(", ")}`}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {group.templates.map((t) => {
          const isKeep = t.id === keep;
          const merging = !isKeep && merge.has(t.id);
          return (
            <li
              key={t.id}
              className={cx(
                "flex flex-col overflow-hidden rounded-md border-2",
                isKeep ? "border-accent" : merging ? "border-border" : "border-dashed border-border opacity-60",
              )}
            >
              <a href={`${mediaBase.replace(/\/$/, "")}/${t.key}`} target="_blank" rel="noreferrer noopener" className="relative block bg-surface-2" aria-label={`התמונה של ${name(t)} בגודל מלא`}>
                <img src={imageUrl(mediaBase, thumbKey(t.key))} alt="" loading="lazy" className="aspect-square w-full object-contain" />
                {isKeep && (
                  <span className="absolute start-2 top-2"><Badge tone="accent">נשארת</Badge></span>
                )}
              </a>
              <div className="border-b border-border bg-surface-2 py-1 text-center text-sm font-medium tabular-nums" dir="ltr">
                {t.w} × {t.h}
              </div>
              <div className="flex flex-1 flex-col gap-1 p-2 text-sm">
                <div className="flex items-start gap-1">
                  <a href={`/admin/templates/${t.id}`} onClick={linkClick} className="min-w-0 flex-1 font-medium hover:underline">
                    <span className="line-clamp-2">{t.he || <span className="text-danger-text">אין שם בעברית</span>}</span>
                  </a>
                  {!!t.featured && <Star className="size-4 shrink-0 fill-current text-accent" aria-label="מומלץ" />}
                </div>
                {t.en && <div className="truncate text-fg-muted" dir="auto">{t.en}</div>}
                {t.desc && <p className="line-clamp-3 text-fg-muted" title={t.desc}>{t.desc}</p>}
                {t.info && (
                  <a href={t.info} target="_blank" rel="noreferrer noopener" className="truncate text-fg-muted underline" dir="ltr">
                    {t.info.replace(/^https?:\/\/(www\.)?/, "")}
                  </a>
                )}
                <div className="text-fg-subtle">
                  #{t.id}
                  {!isKeep && dist.has(t.id) && ` · הפרש ${dist.get(t.id)}`}
                </div>
                <div className="text-fg-subtle">
                  {t.opens.toLocaleString("he-IL")} פתיחות · {t.downloads.toLocaleString("he-IL")} הורדות
                </div>
                <a href={`/t/${encodeURIComponent(t.slug)}`} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fg-muted hover:underline" dir="ltr">
                  <ExternalLink className="size-3.5" aria-hidden />
                  <span className="truncate">/t/{t.slug}</span>
                </a>
                <div className="mt-auto flex flex-col gap-1 pt-1">
                  <label className="flex min-h-9 cursor-pointer items-center gap-2">
                    <input type="radio" name={`keep-${ids.join("-")}`} checked={isKeep} onChange={() => setKeep(t.id)} className="size-5 accent-[var(--accent)]" />
                    להשאיר את זו
                  </label>
                  {!isKeep && (
                    <label className="flex min-h-9 cursor-pointer items-center gap-2">
                      <input type="checkbox" checked={merging} onChange={() => toggle(t.id)} className="size-5 accent-[var(--accent)]" />
                      למזג לתוכה
                    </label>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {choices.length > 0 && (
        <fieldset className="mt-3 rounded-md border border-border p-3">
          <legend className="px-1 text-sm font-medium">הפרטים של התבנית שנשארת</legend>
          <div className="flex flex-col gap-3">
            {choices.map(({ field, label, opts }) => (
              <div key={field} className="flex flex-col gap-1" role="radiogroup" aria-label={label}>
                <span className="text-sm text-fg-muted">{label}</span>
                {opts.map((t) => (
                  <Option key={t.id} name={`${field}-${ids.join("-")}`} checked={fromId(field) === t.id} onChange={() => setPick((p) => ({ ...p, [field]: t.id }))}>
                    <span className={cx("min-w-0 break-words", field === "info" && "[direction:ltr] [unicode-bidi:plaintext]")} dir="auto">{t[field]}</span>
                    <span className="shrink-0 text-fg-subtle">{t.id === keep ? "(הנוכחי)" : `(מ-#${t.id})`}</span>
                  </Option>
                ))}
              </div>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="primary" icon={<Merge />} disabled={busy || !drop.length} onClick={() => setConfirm(true)}>
          {drop.length > 1 ? `מיזוג ${drop.length} תבניות` : "מיזוג"}
        </Button>
        <Button icon={<X />} disabled={busy} onClick={dismiss}>
          לא כפולות
        </Button>
      </div>
      <Confirm
        open={confirm}
        title="למזג?"
        action="מיזוג"
        onConfirm={doMerge}
        onClose={() => setConfirm(false)}
      >
        <div className="flex flex-col gap-2 pt-1 text-fg-muted">
          <p>
            נשארת: <strong className="text-fg">{name(keepT)}</strong> (#{keepT.id})
          </p>
          <p>
            מוסתרות וממוזגות לתוכה:{" "}
            {group.templates
              .filter((t) => drop.includes(t.id))
              .map((t) => `${name(t)} (#${t.id})`)
              .join(", ")}
          </p>
          {Object.keys(fields).length > 0 && (
            <p>
              יועתקו אליה:{" "}
              {FIELDS.filter(([f]) => fromId(f) !== keep).map(([f, label]) => `${label} מ-#${fromId(f)}`).join(", ")}
            </p>
          )}
          <p className="flex items-start gap-1.5">
            <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
            השמות שלהן יהפכו למילות חיפוש, הסטטיסטיקה תעבור, וקישורים ישנים יפנו לתבנית שנשארת. התמונות לא נמחקות.
          </p>
        </div>
      </Confirm>
    </section>
  );
}

function Option({ name, checked, onChange, children }: { name: string; checked: boolean; onChange: () => void; children: ReactNode }) {
  return (
    <label className={cx("flex min-h-10 cursor-pointer items-start gap-2 rounded-md px-2 py-2", checked && "bg-accent-soft")}>
      <input type="radio" name={name} checked={checked} onChange={onChange} className="mt-0.5 size-5 shrink-0 accent-[var(--accent)]" />
      <span className="flex min-w-0 flex-1 flex-wrap gap-x-2">{children}</span>
    </label>
  );
}
