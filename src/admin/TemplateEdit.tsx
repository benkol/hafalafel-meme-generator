import { useEffect, useState } from "react";
import { ArrowRight, ExternalLink, ImagePlus, Save, Trash2, TriangleAlert } from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { Segmented } from "../ui/Segmented";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { TemplateCard } from "../ui/TemplateCard";
import { useToast } from "../ui/Toast";
import { ImageSourceSheet } from "../components/ImageSourceSheet";
import { prepareTemplate } from "../lib/imageproc";
import { navigate } from "../lib/router";
import { api, date, errorText, imageUrl, thumbKey } from "./api";
import { Badge, Confirm, STATUS_LABEL } from "./ui";

type Detail = {
  template: {
    id: number; slug: string; title_he: string | null; title_en: string | null; description_he: string | null; info_url: string | null;
    origin: "il" | "intl"; status: "published" | "hidden" | "pending" | "rejected"; is_featured: number; image_key: string; width: number; height: number;
    created_at: number; published_at: number | null;
  };
  aliases: string[];
  stats: { opens_total: number; downloads_total: number; shares_total: number; last_used_at: number | null } | null;
  submission: { submitter_name: string | null; submitter_email: string | null; note: string | null; created_at: number } | null;
  mergedInto: number | null;
  duplicates: { id: number; slug: string; title_he: string | null; title_en: string | null; image_key: string; distance: number }[];
};
type Img = Awaited<ReturnType<typeof prepareTemplate>>;
const EMPTY = { titleHe: "", titleEn: "", desc: "", info: "", slug: "", aliases: "", il: true, featured: false, status: "published" as "published" | "hidden" };

/** Create or edit one template. */
export default function TemplateEdit({ id, mediaBase }: { id: number | null; mediaBase: string }) {
  const toast = useToast();
  const [d, setD] = useState<Detail | null>(null);
  const [f, setF] = useState(EMPTY);
  const [img, setImg] = useState<Img | null>(null);
  const [pick, setPick] = useState(false);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    if (id === null) return;
    api<Detail>(`/templates/${id}`).then(
      (r) => {
        setD(r);
        const t = r.template;
        setF({
          titleHe: t.title_he ?? "", titleEn: t.title_en ?? "", desc: t.description_he ?? "", info: t.info_url ?? "", slug: t.slug,
          aliases: r.aliases.join(", "), il: t.origin === "il", featured: !!t.is_featured, status: t.status === "hidden" ? "hidden" : "published",
        });
      },
      (e) => toast(errorText(e), "error"),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fields = () => ({
    titleHe: f.titleHe, titleEn: f.titleEn, desc: f.desc, info: f.info, origin: f.il ? "il" : "intl", featured: f.featured,
    aliases: f.aliases.split(/[,\n]/).map((a) => a.trim()).filter(Boolean),
    ...(id !== null ? { slug: f.slug, status: f.status } : { slug: f.slug || undefined }),
  });

  const imageForm = (i: Img) => {
    const body = new FormData();
    body.append("full", i.full, "full.webp");
    body.append("thumb", i.thumb, "thumb.webp");
    body.append("w", String(i.w));
    body.append("h", String(i.h));
    body.append("phash", i.phash);
    return body;
  };

  const save = async () => {
    if (!f.titleHe.trim() && !f.titleEn.trim()) return toast("צריך שם בעברית או באנגלית", "error");
    setBusy(true);
    try {
      if (id === null) {
        if (!img) throw Object.assign(new Error(), { code: "image" });
        const body = imageForm(img);
        body.append("fields", JSON.stringify(fields()));
        const r = await api<{ id: number }>("/templates", { method: "POST", body });
        toast("התבנית נוצרה ופורסמה");
        navigate(`/admin/templates/${r.id}`, { replace: true });
      } else {
        if (img) await api(`/templates/${id}/image`, { method: "PUT", body: imageForm(img) });
        await api(`/templates/${id}`, { method: "PATCH", json: fields() });
        toast("נשמר");
        setImg(null);
        setD(await api<Detail>(`/templates/${id}`));
      }
    } catch (e) {
      toast((e as { code?: string }).code === "image" ? "בחרו תמונה" : errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setDel(false);
    try {
      await api(`/templates/${id}`, { method: "DELETE" });
      toast("התבנית נמחקה");
      navigate("/admin/templates", { replace: true });
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  if (id !== null && !d) return <div className="h-60 animate-pulse rounded-lg bg-surface-2" />;
  const t = d?.template;
  const preview = img?.preview ?? (t ? imageUrl(mediaBase, thumbKey(t.image_key)) : null);
  const pending = t?.status === "pending";

  return (
    <>
      <div className="mb-4 flex items-center gap-2">
        <IconButton label="חזרה לרשימה" icon={<ArrowRight />} onClick={() => (history.length > 1 ? history.back() : navigate("/admin/templates"))} />
        <h1 className="min-w-0 flex-1 truncate text-2xl font-bold">{id === null ? "תבנית חדשה" : f.titleHe || f.titleEn || "תבנית"}</h1>
        {t && <Badge tone={STATUS_LABEL[t.status][1]}>{STATUS_LABEL[t.status][0]}</Badge>}
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="flex flex-col gap-4">
          <div className="w-44">
            {preview ? (
              <TemplateCard href="#" thumb={preview} title={f.titleHe || f.titleEn || "שם התבנית"} onClick={(e) => e.preventDefault()} />
            ) : (
              <button type="button" onClick={() => setPick(true)} className="flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong text-fg-muted hover:border-accent">
                <ImagePlus className="size-7" aria-hidden />
                בחירת תמונה
              </button>
            )}
          </div>
          <p className="text-sm text-fg-subtle">כך התבנית תיראה בגלריה.</p>
          <Button icon={<ImagePlus />} onClick={() => setPick(true)} className="self-start">
            {preview ? "החלפת התמונה" : "בחירת תמונה"}
          </Button>
          {img && <p className="text-sm text-accent-text">התמונה החדשה תישמר כשתלחצו "שמירה" ({img.w}×{img.h})</p>}
          {t && d?.stats && (
            <dl className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-3 text-sm">
              <dt className="text-fg-muted">פתיחות</dt><dd>{d.stats.opens_total.toLocaleString("he-IL")}</dd>
              <dt className="text-fg-muted">הורדות</dt><dd>{d.stats.downloads_total.toLocaleString("he-IL")}</dd>
              <dt className="text-fg-muted">שיתופים</dt><dd>{d.stats.shares_total.toLocaleString("he-IL")}</dd>
              <dt className="text-fg-muted">שימוש אחרון</dt><dd>{date(d.stats.last_used_at)}</dd>
              <dt className="text-fg-muted">נוצרה</dt><dd>{date(t.created_at)}</dd>
            </dl>
          )}
          {d?.submission && (
            <p className="rounded-md bg-surface-2 p-3 text-sm text-fg-muted">
              הוצעה על ידי {d.submission.submitter_name || "אנונימי"} ב-{date(d.submission.created_at)}
              {d.submission.note ? `: ״${d.submission.note}״` : ""}
            </p>
          )}
          {d?.mergedInto && (
            <p className="rounded-md bg-surface-2 p-3 text-sm text-fg-muted">
              מוזגה לתוך{" "}
              <a href={`/admin/templates/${d.mergedInto}`} className="underline">
                תבנית #{d.mergedInto}
              </a>
              . קישורים ישנים מפנים לשם. פרסום מחדש מבטל את ההפניה.
            </p>
          )}
          {!!d?.duplicates.length && (
            <div className="rounded-md border border-danger/40 bg-danger-soft p-3 text-sm">
              <p className="mb-2 flex items-center gap-1.5 font-medium text-danger-text">
                <TriangleAlert className="size-4" aria-hidden />
                תבניות דומות
              </p>
              <ul className="flex flex-col gap-1">
                {d.duplicates.map((x) => (
                  <li key={x.id}>
                    <a href={`/admin/templates/${x.id}`} className="underline">
                      {x.title_he || x.title_en} (#{x.id})
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <form
          className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4 sm:p-5"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <TextField label="שם בעברית" value={f.titleHe} onChange={set("titleHe")} maxLength={120} />
          <TextField label="שם באנגלית" dir="ltr" value={f.titleEn} onChange={set("titleEn")} maxLength={120} />
          <TextField label="תיאור" value={f.desc} onChange={set("desc")} maxLength={400} />
          <div className="flex items-end gap-2">
            <TextField label="קישור למקור" dir="ltr" type="url" value={f.info} onChange={set("info")} className="flex-1" />
            {f.info && (
              <a href={f.info} target="_blank" rel="noreferrer noopener" className="grid size-12 place-items-center rounded-md text-fg-muted hover:bg-surface-2" aria-label="פתיחת הקישור">
                <ExternalLink className="size-5" />
              </a>
            )}
          </div>
          <TextField label="מילות חיפוש נוספות" hint="מופרדות בפסיק, למשל: ביבי, נתניהו, bibi" value={f.aliases} onChange={set("aliases")} />
          <TextField label="כתובת (slug)" dir="ltr" hint={f.slug ? `/t/${f.slug}` : "נוצר אוטומטית מהשם באנגלית"} value={f.slug} onChange={set("slug")} maxLength={60} />
          <Switch label="מם ישראלי" checked={f.il} onChange={(v) => setF((x) => ({ ...x, il: v }))} />
          <Switch label="מומלץ" hint="מופיע ראשון בגלריה" checked={f.featured} onChange={(v) => setF((x) => ({ ...x, featured: v }))} />
          {id !== null && !pending && (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-fg-muted">מצב</span>
              <Segmented
                label="מצב"
                value={f.status}
                onChange={(v) => setF((x) => ({ ...x, status: v }))}
                options={[
                  { value: "published", label: "מפורסם" },
                  { value: "hidden", label: "מוסתר" },
                ]}
              />
            </div>
          )}
          {pending && <p className="text-sm text-accent-text">ההצעה ממתינה. אפשר לאשר או לדחות אותה בתור האישורים.</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button type="submit" variant="primary" icon={<Save />} disabled={busy}>
              {busy ? "שומר..." : id === null ? "יצירה ופרסום" : "שמירה"}
            </Button>
            {t && t.status !== "pending" && (
              <a href={`/t/${t.slug}`} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-md px-4 text-fg hover:bg-surface-2">
                <ExternalLink className="size-5" aria-hidden />
                צפייה באתר
              </a>
            )}
            {id !== null && (
              <Button variant="ghost" icon={<Trash2 />} className="ms-auto text-danger-text hover:bg-danger-soft" onClick={() => setDel(true)}>
                מחיקה
              </Button>
            )}
          </div>
        </form>
      </div>

      <ImageSourceSheet
        open={pick}
        onClose={() => setPick(false)}
        title="תמונת התבנית"
        onImage={async (b) => {
          setPick(false);
          try {
            setImg(await prepareTemplate(b));
          } catch {
            toast("לא הצלחנו לקרוא את התמונה", "error");
          }
        }}
      />
      <Confirm
        open={del}
        title="למחוק את התבנית?"
        body="התבנית, התמונות שלה והספירות יימחקו לצמיתות. אם רק רוצים להוריד אותה מהגלריה, עדיף להסתיר."
        action="מחיקה לצמיתות"
        danger
        onConfirm={remove}
        onClose={() => setDel(false)}
      />
    </>
  );
}
