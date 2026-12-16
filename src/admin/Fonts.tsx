import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { useToast } from "../ui/Toast";
import { FontPicker } from "../editor/FontPicker";
import type { FontChoice } from "../editor/fonts";
import { cx } from "../lib/cx";
import { api, errorText } from "./api";
import { Badge, Confirm, PageTitle } from "./ui";

type Font = {
  id: number; source: "google" | "licensed"; family: string; label: string | null; weights: number[]; hasFile: number;
  credit: string | null; creditUrl: string | null; isDefault: number; isPinned: number; isActive: number;
};

export default function Fonts() {
  const toast = useToast();
  const [fonts, setFonts] = useState<Font[] | null>(null);
  const [picker, setPicker] = useState(false);
  const [licensed, setLicensed] = useState(false);
  const [del, setDel] = useState<Font | null>(null);

  const load = () => api<{ fonts: Font[] }>("/fonts").then((d) => setFonts(d.fonts), (e) => toast(errorText(e), "error"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = async (f: Font, p: Record<string, unknown>) => {
    try {
      await api(`/fonts/${f.id}`, { method: "PATCH", json: p });
      load();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };
  const move = async (i: number, dir: -1 | 1) => {
    if (!fonts) return;
    const list = [...fonts];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setFonts(list);
    await api("/fonts/order", { method: "POST", json: { ids: list.map((f) => f.id) } }).catch((e) => toast(errorText(e), "error"));
  };
  const pin = async (c: FontChoice) => {
    try {
      await api("/fonts", { method: "POST", json: { family: c.family, label: c.label, weights: c.weights, hebrew: c.hebrew } });
      toast(`${c.family} נוסף לראש הרשימה`);
      load();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };
  const remove = async () => {
    const f = del!;
    setDel(null);
    try {
      await api(`/fonts/${f.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <>
      <PageTitle title="גופנים">
        <Button icon={<Upload />} onClick={() => setLicensed(true)}>
          גופן מורשה
        </Button>
        <Button variant="primary" icon={<Plus />} onClick={() => setPicker(true)}>
          הצמדת גופן מ-Google
        </Button>
      </PageTitle>
      <p className="mb-4 max-w-2xl text-sm text-fg-muted">
        הגופנים כאן מופיעים בראש בוחר הגופנים בעורך, בסדר הזה. כל שאר גופני Google זמינים בחיפוש. הגופן שמסומן כברירת מחדל משמש לטקסט חדש.
      </p>
      {!fonts ? (
        <div className="h-60 animate-pulse rounded-lg bg-surface-2" />
      ) : (
        <ul className="flex flex-col gap-3">
          {fonts.map((f, i) => (
            <li key={f.id} className={cx("rounded-lg border bg-surface p-4", f.isDefault ? "border-accent" : "border-border", !f.isActive && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-semibold">{f.label || f.family}</span>
                <span className="text-sm text-fg-muted" dir="ltr">{f.family}</span>
                <Badge>{f.source === "licensed" ? "מורשה" : "Google"}</Badge>
                {!!f.isDefault && <Badge tone="accent">ברירת מחדל</Badge>}
                {f.source === "licensed" && !f.hasFile && <Badge tone="danger">אין קובץ</Badge>}
                <span className="ms-auto flex">
                  <IconButton label="הזזה למעלה" icon={<ArrowUp />} onClick={() => move(i, -1)} disabled={i === 0} />
                  <IconButton label="הזזה למטה" icon={<ArrowDown />} onClick={() => move(i, 1)} disabled={i === fonts.length - 1} />
                  <IconButton label="מחיקה" tone="danger" icon={<Trash2 />} onClick={() => setDel(f)} />
                </span>
              </div>
              <p className="text-sm text-fg-subtle">עוביים: {f.weights.join(", ")}</p>
              <div className="mt-3 grid gap-x-6 sm:grid-cols-3">
                <Switch label="ברירת מחדל" checked={!!f.isDefault} onChange={(v) => v && patch(f, { isDefault: true })} />
                <Switch label="בראש הרשימה" checked={!!f.isPinned} onChange={(v) => patch(f, { isPinned: v })} />
                <Switch label="פעיל" checked={!!f.isActive} onChange={(v) => patch(f, { isActive: v })} />
              </div>
              <FontDetails f={f} onSave={(p) => patch(f, p)} />
            </li>
          ))}
        </ul>
      )}
      <FontPicker open={picker} onClose={() => setPicker(false)} pinned={[]} value="" onPick={pin} />
      <LicensedUpload open={licensed} onClose={() => setLicensed(false)} fonts={fonts ?? []} onDone={load} />
      <Confirm
        open={!!del}
        title="להסיר את הגופן?"
        body={del?.source === "licensed" ? "הגופן וקבצי הגופן שלו יימחקו מהאחסון הפרטי." : "הגופן יוסר מראש הרשימה. הוא עדיין יהיה זמין בחיפוש."}
        action="הסרה"
        danger
        onConfirm={remove}
        onClose={() => setDel(null)}
      />
    </>
  );
}

function FontDetails({ f, onSave }: { f: Font; onSave: (p: Record<string, unknown>) => void }) {
  const [v, setV] = useState({ label: f.label ?? "", credit: f.credit ?? "", creditUrl: f.creditUrl ?? "" });
  const dirty = v.label !== (f.label ?? "") || v.credit !== (f.credit ?? "") || v.creditUrl !== (f.creditUrl ?? "");
  return (
    <details className="mt-2">
      <summary className="cursor-pointer py-2 text-sm text-accent-text">שם וקרדיט</summary>
      <div className="grid gap-3 pt-2 sm:grid-cols-3">
        <TextField label="שם בעברית" value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} />
        <TextField label="קרדיט" value={v.credit} onChange={(e) => setV({ ...v, credit: e.target.value })} />
        <TextField label="קישור לקרדיט" dir="ltr" value={v.creditUrl} onChange={(e) => setV({ ...v, creditUrl: e.target.value })} />
      </div>
      {dirty && (
        <Button variant="primary" className="mt-3" onClick={() => onSave(v)}>
          שמירה
        </Button>
      )}
    </details>
  );
}

/** Upload a licensed font file. It goes only to the private bucket, never to GitHub. */
function LicensedUpload({ open, onClose, fonts, onDone }: { open: boolean; onClose: () => void; fonts: Font[]; onDone: () => void }) {
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const firstLicensed = fonts.find((f) => f.source === "licensed");
  const [v, setV] = useState({ family: "", label: "", weight: "700", credit: "", creditUrl: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open && firstLicensed) setV((x) => ({ ...x, family: x.family || firstLicensed.family }));
  }, [open, firstLicensed]);

  const send = async () => {
    const fl = file.current?.files?.[0];
    if (!v.family.trim() || !fl) return toast("בחרו שם וקובץ", "error");
    setBusy(true);
    const body = new FormData();
    Object.entries(v).forEach(([k, val]) => body.append(k, val));
    body.append("file", fl);
    try {
      await api("/fonts/licensed", { method: "POST", body });
      toast("הקובץ הועלה לאחסון הפרטי");
      onDone();
      onClose();
    } catch (e) {
      toast(errorText(e), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Confirm open={open} title="גופן מורשה" action={busy ? "מעלה..." : "העלאה"} onConfirm={send} onClose={onClose}>
      <div className="flex flex-col gap-3 pt-2">
        <p className="text-sm text-fg-muted">הקובץ נשמר רק באחסון הפרטי ונשלח לעורך מוגן. החלפת קובץ קיים: אותו שם ואותו עובי.</p>
        <TextField label="שם הגופן (באנגלית)" dir="ltr" value={v.family} onChange={(e) => setV({ ...v, family: e.target.value })} />
        <TextField label="שם בעברית" value={v.label} onChange={(e) => setV({ ...v, label: e.target.value })} />
        <label className="flex flex-col gap-1.5 text-sm font-medium text-fg-muted">
          עובי
          <select value={v.weight} onChange={(e) => setV({ ...v, weight: e.target.value })} className="h-12 rounded-md border border-border bg-surface-2 px-3 text-base text-fg">
            {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
              <option key={w} value={w}>{w}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-fg-muted">
          קובץ (woff2, woff, ttf או otf)
          <input ref={file} type="file" accept=".woff2,.woff,.ttf,.otf" className="text-base text-fg file:me-3 file:h-10 file:cursor-pointer file:rounded-md file:border file:border-border-strong file:bg-surface file:px-3" />
        </label>
        <TextField label="קרדיט" value={v.credit} onChange={(e) => setV({ ...v, credit: e.target.value })} />
        <TextField label="קישור לקרדיט" dir="ltr" value={v.creditUrl} onChange={(e) => setV({ ...v, creditUrl: e.target.value })} />
      </div>
    </Confirm>
  );
}
