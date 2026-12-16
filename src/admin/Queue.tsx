import { useEffect, useState } from "react";
import { Check, ExternalLink, TriangleAlert, X } from "lucide-react";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { useToast } from "../ui/Toast";
import { api, date, errorText, imageUrl, thumbKey } from "./api";
import { Confirm, Empty, PageTitle } from "./ui";

type Dup = { id: number; slug: string; title_he: string | null; title_en: string | null; image_key: string; distance: number };
type PendingTemplate = {
  id: number; title_he: string | null; title_en: string | null; description_he: string | null; info_url: string | null; origin: "il" | "intl";
  image_key: string; width: number; height: number; submitter_name: string | null; submitter_email: string | null; note: string | null;
  submitted_at: number | null; duplicates: Dup[];
};
type PendingSticker = { id: number; name_he: string | null; category: string | null; image_key: string; submitter_name: string | null; note: string | null; submitted_at: number | null };
type Data = { mediaBase: string; templates: PendingTemplate[]; stickers: PendingSticker[] };

/** One queue for suggested templates and stickers. */
export default function Queue() {
  const [data, setData] = useState<Data | null>(null);
  const toast = useToast();
  const load = () => api<Data>("/queue").then(setData, (e) => toast(errorText(e), "error"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const drop = (kind: "templates" | "stickers", id: number) =>
    setData((d) => (d ? { ...d, [kind]: (d[kind] as { id: number }[]).filter((x) => x.id !== id) } : d));

  if (!data) return <div className="h-60 animate-pulse rounded-lg bg-surface-2" />;
  const total = data.templates.length + data.stickers.length;
  return (
    <>
      <PageTitle title={`תור אישורים${total ? ` (${total})` : ""}`} />
      {!total && <Empty>אין הצעות שמחכות לבדיקה.</Empty>}
      <div className="flex flex-col gap-4">
        {data.templates.map((t) => (
          <TemplateCard key={t.id} t={t} mediaBase={data.mediaBase} onDone={() => drop("templates", t.id)} />
        ))}
      </div>
      {data.stickers.length > 0 && (
        <>
          <h2 className="mt-8 mb-3 text-xl font-semibold">מדבקות</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.stickers.map((s) => (
              <StickerCard key={s.id} s={s} onDone={() => drop("stickers", s.id)} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function Submitter({ name, email, note, at }: { name: string | null; email?: string | null; note: string | null; at: number | null }) {
  return (
    <div className="rounded-md bg-surface-2 p-3 text-sm">
      <div className="text-fg-muted">
        נשלח {date(at)}
        {name ? ` · ${name}` : ""}
        {email ? (
          <>
            {" · "}
            <a href={`mailto:${email}`} className="text-accent-text underline" dir="ltr">
              {email}
            </a>
          </>
        ) : null}
      </div>
      {note && <p className="mt-1">״{note}״</p>}
    </div>
  );
}

function Reject({ open, onClose, onReject }: { open: boolean; onClose: () => void; onReject: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Confirm open={open} title="דחיית ההצעה" action="דחייה" danger onClose={onClose} onConfirm={() => onReject(reason)}>
      <div className="pt-2">
        <TextField label="סיבה (לא חובה, נשמרת ביומן)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </div>
    </Confirm>
  );
}

function TemplateCard({ t, mediaBase, onDone }: { t: PendingTemplate; mediaBase: string; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ titleHe: t.title_he ?? "", titleEn: t.title_en ?? "", desc: t.description_he ?? "", info: t.info_url ?? "", il: t.origin === "il" });
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  const approve = async () => {
    setBusy(true);
    try {
      await api(`/queue/template/${t.id}/approve`, {
        method: "POST",
        json: { titleHe: f.titleHe, titleEn: f.titleEn, desc: f.desc, info: f.info, origin: f.il ? "il" : "intl" },
      });
      toast("התבנית פורסמה");
      onDone();
    } catch (e) {
      toast(errorText(e), "error");
      setBusy(false);
    }
  };
  const reject = async (reason: string) => {
    setRejecting(false);
    setBusy(true);
    try {
      await api(`/queue/template/${t.id}/reject`, { method: "POST", json: { reason } });
      toast("ההצעה נדחתה");
      onDone();
    } catch (e) {
      toast(errorText(e), "error");
      setBusy(false);
    }
  };

  return (
    <article className="grid gap-4 rounded-lg border border-border bg-surface p-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className="flex flex-col gap-3">
        <a href={imageUrl(mediaBase, t.image_key)} target="_blank" rel="noreferrer" className="grid place-items-center overflow-hidden rounded-md border border-border bg-canvas">
          <img src={imageUrl(mediaBase, t.image_key)} alt="" className="max-h-80 w-auto object-contain" />
        </a>
        <p className="text-sm text-fg-subtle ltr-nums">
          {t.width}×{t.height}
        </p>
        {t.duplicates.length > 0 && (
          <div className="rounded-md border border-danger/40 bg-danger-soft p-3">
            <p className="mb-2 flex items-center gap-1.5 text-sm font-medium text-danger-text">
              <TriangleAlert className="size-4" aria-hidden />
              נראית כמו תבנית שכבר קיימת
            </p>
            <div className="flex flex-wrap gap-2">
              {t.duplicates.map((d) => (
                <a key={d.id} href={`/t/${d.slug}`} target="_blank" rel="noreferrer" className="w-24 text-xs" title={`הבדל: ${d.distance}`}>
                  <img src={imageUrl(mediaBase, thumbKey(d.image_key))} alt="" className="aspect-square w-full rounded-sm object-cover" />
                  <span className="mt-1 block truncate">{d.title_he || d.title_en}</span>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <TextField label="שם בעברית" value={f.titleHe} onChange={set("titleHe")} />
        <TextField label="שם באנגלית" dir="ltr" value={f.titleEn} onChange={set("titleEn")} />
        <TextField label="תיאור" value={f.desc} onChange={set("desc")} />
        <div className="flex items-end gap-2">
          <TextField label="קישור למקור" dir="ltr" value={f.info} onChange={set("info")} className="flex-1" />
          {f.info && (
            <a href={f.info} target="_blank" rel="noreferrer noopener" className="grid size-12 place-items-center rounded-md text-fg-muted hover:bg-surface-2" aria-label="פתיחת הקישור">
              <ExternalLink className="size-5" />
            </a>
          )}
        </div>
        <Switch label="מם ישראלי" checked={f.il} onChange={(v) => setF((x) => ({ ...x, il: v }))} />
        <Submitter name={t.submitter_name} email={t.submitter_email} note={t.note} at={t.submitted_at} />
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" icon={<Check />} onClick={approve} disabled={busy || (!f.titleHe.trim() && !f.titleEn.trim())}>
            אישור ופרסום
          </Button>
          <Button icon={<X />} onClick={() => setRejecting(true)} disabled={busy}>
            דחייה
          </Button>
        </div>
      </div>
      <Reject open={rejecting} onClose={() => setRejecting(false)} onReject={reject} />
    </article>
  );
}

function StickerCard({ s, onDone }: { s: PendingSticker; onDone: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(s.name_he ?? "");
  const [category, setCategory] = useState(s.category ?? "");
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const act = async (what: "approve" | "reject", reason?: string) => {
    setRejecting(false);
    setBusy(true);
    try {
      await api(`/queue/sticker/${s.id}/${what}`, { method: "POST", json: what === "approve" ? { name, category } : { reason } });
      toast(what === "approve" ? "המדבקה פורסמה" : "ההצעה נדחתה");
      onDone();
    } catch (e) {
      toast(errorText(e), "error");
      setBusy(false);
    }
  };
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="grid h-40 place-items-center rounded-md border border-border p-2 checkerboard">
        <img src={imageUrl("", s.image_key)} alt="" className="max-h-full max-w-full object-contain" />
      </div>
      <TextField label="שם" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="קטגוריה" value={category} onChange={(e) => setCategory(e.target.value)} />
      <Submitter name={s.submitter_name} note={s.note} at={s.submitted_at} />
      <div className="flex gap-2">
        <Button variant="primary" icon={<Check />} onClick={() => act("approve")} disabled={busy}>
          אישור
        </Button>
        <Button icon={<X />} onClick={() => setRejecting(true)} disabled={busy}>
          דחייה
        </Button>
      </div>
      <Reject open={rejecting} onClose={() => setRejecting(false)} onReject={(r) => act("reject", r)} />
    </article>
  );
}
