import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff, Plus, Search, Star } from "lucide-react";
import { Button } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { useToast } from "../ui/Toast";
import { normalize } from "../lib/catalog";
import { useDebounced } from "../lib/local";
import { linkClick, navigate } from "../lib/router";
import { cx } from "../lib/cx";
import { api, date, errorText, imageUrl, thumbKey, type AdminTemplate } from "./api";
import { Badge, Empty, PageTitle, STATUS_LABEL } from "./ui";

type Filter = "all" | "published" | "hidden" | "pending" | "il" | "intl" | "nohe" | "unused" | "featured";
const FILTERS: Array<[Filter, string]> = [
  ["all", "הכל"],
  ["published", "פורסם"],
  ["hidden", "מוסתר"],
  ["pending", "ממתין"],
  ["il", "ישראלי"],
  ["intl", "עולמי"],
  ["nohe", "בלי שם בעברית"],
  ["unused", "לא בשימוש"],
  ["featured", "מומלץ"],
];
type Sort = "opens" | "new" | "name" | "recent";
const PAGE = 100;
// Kept while moving between the list and an edit page.
const saved = { q: "", filter: "all" as Filter, sort: "opens" as Sort };

export default function Templates({ mediaBase }: { mediaBase: string }) {
  const toast = useToast();
  const [all, setAll] = useState<(AdminTemplate & { _s: string })[] | null>(null);
  const [q, setQ] = useState(saved.q);
  const [filter, setFilter] = useState<Filter>(saved.filter);
  const [sort, setSort] = useState<Sort>(saved.sort);
  const [count, setCount] = useState(PAGE);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const dq = useDebounced(q, 200);

  const load = () =>
    api<{ templates: AdminTemplate[] }>("/templates").then(
      (d) => setAll(d.templates.map((t) => ({ ...t, _s: normalize(`${t.he ?? ""} ${t.en ?? ""} ${t.slug} ${t.id}`) }))),
      (e) => toast(errorText(e), "error"),
    );
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    Object.assign(saved, { q, filter, sort });
    setCount(PAGE);
  }, [q, filter, sort]);

  const list = useMemo(() => {
    if (!all) return [];
    const words = normalize(dq).split(" ").filter(Boolean);
    const yearAgo = Date.now() / 1000 - 365 * 86400;
    const l = all.filter((t) => {
      if (!words.every((w) => t._s.includes(w))) return false;
      switch (filter) {
        case "published": case "hidden": case "pending": return t.status === filter;
        case "il": case "intl": return t.origin === filter;
        case "nohe": return !t.he;
        case "unused": return !t.lastUsed || t.lastUsed < yearAgo;
        case "featured": return !!t.featured;
        default: return true;
      }
    });
    const by: Record<Sort, (a: AdminTemplate, b: AdminTemplate) => number> = {
      opens: (a, b) => b.opens - a.opens,
      new: (a, b) => b.id - a.id,
      name: (a, b) => (a.he || a.en || "").localeCompare(b.he || b.en || "", "he"),
      recent: (a, b) => (b.lastUsed ?? 0) - (a.lastUsed ?? 0),
    };
    return l.sort(by[sort]);
  }, [all, dq, filter, sort]);

  const toggle = (id: number) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const bulk = async (action: string, origin?: string) => {
    try {
      await api("/templates/bulk", { method: "POST", json: { ids: [...sel], action, origin } });
      toast(`עודכנו ${sel.size} תבניות`);
      setSel(new Set());
      load();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <>
      <PageTitle title="תבניות">
        <Button variant="primary" icon={<Plus />} onClick={() => navigate("/admin/templates/new")}>
          תבנית חדשה
        </Button>
      </PageTitle>
      <div className="flex flex-col gap-2">
        <div className="flex h-12 items-center gap-2 rounded-md border border-border bg-surface px-3 focus-within:border-accent">
          <Search className="size-5 text-fg-subtle" aria-hidden />
          <input
            type="search"
            aria-label="חיפוש"
            placeholder="חיפוש לפי שם, slug או מספר"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
          />
          <label className="flex items-center gap-2 text-sm text-fg-muted">
            <span className="max-sm:sr-only">מיון</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="h-9 cursor-pointer rounded-md border border-border bg-surface-2 px-2">
              <option value="opens">הכי בשימוש</option>
              <option value="recent">שימוש אחרון</option>
              <option value="new">חדשים</option>
              <option value="name">שם</option>
            </select>
          </label>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]">
          {FILTERS.map(([k, label]) => (
            <Chip key={k} selected={filter === k} onClick={() => setFilter(k)}>
              {label}
            </Chip>
          ))}
        </div>
      </div>

      {sel.size > 0 && (
        <div className="sticky top-28 z-10 my-3 flex flex-wrap items-center gap-2 rounded-lg border border-accent bg-accent-soft p-2">
          <span className="px-2 text-sm font-medium text-accent-text">נבחרו {sel.size}</span>
          <Button icon={<EyeOff />} onClick={() => bulk("hide")}>הסתרה</Button>
          <Button icon={<Eye />} onClick={() => bulk("publish")}>פרסום</Button>
          <Button onClick={() => bulk("origin", "il")}>ישראלי</Button>
          <Button onClick={() => bulk("origin", "intl")}>עולמי</Button>
          <Button icon={<Star />} onClick={() => bulk("feature")}>מומלץ</Button>
          <Button variant="ghost" onClick={() => setSel(new Set())}>ניקוי</Button>
        </div>
      )}

      {!all ? (
        <div className="mt-4 h-60 animate-pulse rounded-lg bg-surface-2" />
      ) : !list.length ? (
        <div className="mt-4"><Empty>אין תבניות שמתאימות לסינון.</Empty></div>
      ) : (
        <>
          <p className="my-3 text-sm text-fg-muted">{list.length.toLocaleString("he-IL")} תבניות</p>
          <ul className="overflow-hidden rounded-lg border border-border bg-surface">
            {list.slice(0, count).map((t) => (
              <li key={t.id} className={cx("flex items-center gap-3 border-b border-border px-3 py-2 last:border-b-0", sel.has(t.id) && "bg-accent-soft")}>
                <label className="grid size-11 shrink-0 cursor-pointer place-items-center">
                  <input type="checkbox" checked={sel.has(t.id)} onChange={() => toggle(t.id)} className="size-5 accent-[var(--accent)]" aria-label={`בחירת ${t.he || t.en}`} />
                </label>
                <a href={`/admin/templates/${t.id}`} onClick={linkClick} className="flex min-w-0 flex-1 items-center gap-3">
                  <img src={imageUrl(mediaBase, thumbKey(t.key))} alt="" loading="lazy" className="size-14 shrink-0 rounded-md bg-surface-2 object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{t.he || <span className="text-danger-text">אין שם בעברית</span>}</div>
                    <div className="truncate text-sm text-fg-muted" dir="auto">{t.en || t.slug}</div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1 text-sm">
                    <div className="flex gap-1">
                      {!!t.featured && <Badge tone="accent">מומלץ</Badge>}
                      <Badge tone={STATUS_LABEL[t.status][1]}>{STATUS_LABEL[t.status][0]}</Badge>
                    </div>
                    <span className="text-fg-subtle max-sm:hidden">
                      {t.opens.toLocaleString("he-IL")} פתיחות · {date(t.lastUsed)}
                    </span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
          {count < list.length && (
            <div className="mt-4 flex justify-center">
              <Button onClick={() => setCount((c) => c + PAGE)}>הצגת עוד</Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
