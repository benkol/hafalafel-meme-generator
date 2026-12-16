import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Trash2, Upload } from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { ImageSourceSheet } from "../components/ImageSourceSheet";
import { BgRemoveSheet } from "../editor/BgRemoveSheet";
import { prepareSticker } from "../lib/imageproc";
import { cx } from "../lib/cx";
import { api, errorText, imageUrl } from "./api";
import { Badge, Confirm, Empty, PageTitle } from "./ui";

type Sticker = { id: number; name: string | null; category: string | null; status: "published" | "hidden"; key: string; uses: number };

export default function Stickers() {
  const toast = useToast();
  const [data, setData] = useState<{ mediaBase: string; stickers: Sticker[] } | null>(null);
  const [pick, setPick] = useState(false);
  const [raw, setRaw] = useState<Blob | null>(null);
  const [del, setDel] = useState<Sticker | null>(null);

  const load = () => api<{ mediaBase: string; stickers: Sticker[] }>("/stickers").then(setData, (e) => toast(errorText(e), "error"));
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patch = async (s: Sticker, p: Partial<Sticker>) => {
    setData((d) => d && { ...d, stickers: d.stickers.map((x) => (x.id === s.id ? { ...x, ...p } : x)) });
    try {
      await api(`/stickers/${s.id}`, { method: "PATCH", json: p });
    } catch (e) {
      toast(errorText(e), "error");
      load();
    }
  };

  const move = async (i: number, dir: -1 | 1) => {
    if (!data) return;
    const list = [...data.stickers];
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setData({ ...data, stickers: list });
    try {
      await api("/stickers/order", { method: "POST", json: { ids: list.map((s) => s.id) } });
    } catch (e) {
      toast(errorText(e), "error");
      load();
    }
  };

  const upload = async (png: Blob) => {
    setRaw(null);
    try {
      const { file, w, h } = await prepareSticker(png);
      const body = new FormData();
      body.append("file", file, "sticker.webp");
      body.append("w", String(w));
      body.append("h", String(h));
      await api("/stickers", { method: "POST", body });
      toast("המדבקה נוספה");
      load();
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  const remove = async () => {
    const s = del!;
    setDel(null);
    try {
      await api(`/stickers/${s.id}`, { method: "DELETE" });
      setData((d) => d && { ...d, stickers: d.stickers.filter((x) => x.id !== s.id) });
      toast("המדבקה נמחקה");
    } catch (e) {
      toast(errorText(e), "error");
    }
  };

  return (
    <>
      <PageTitle title="מדבקות">
        <Button variant="primary" icon={<Upload />} onClick={() => setPick(true)}>
          העלאת מדבקה
        </Button>
      </PageTitle>
      {!data ? (
        <div className="h-60 animate-pulse rounded-lg bg-surface-2" />
      ) : !data.stickers.length ? (
        <Empty>אין עדיין מדבקות.</Empty>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.stickers.map((s, i) => (
            <li key={s.id} className={cx("flex gap-3 rounded-lg border border-border bg-surface p-3", s.status === "hidden" && "opacity-60")}>
              <div className="grid size-24 shrink-0 place-items-center rounded-md border border-border p-1 checkerboard">
                <img src={imageUrl(data.mediaBase, s.key)} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <input
                  aria-label="שם"
                  placeholder="שם"
                  defaultValue={s.name ?? ""}
                  onBlur={(e) => e.target.value !== (s.name ?? "") && patch(s, { name: e.target.value })}
                  className="h-9 rounded-md border border-border bg-surface-2 px-2 focus:border-accent focus:outline-none"
                />
                <input
                  aria-label="קטגוריה"
                  placeholder="קטגוריה"
                  defaultValue={s.category ?? ""}
                  onBlur={(e) => e.target.value !== (s.category ?? "") && patch(s, { category: e.target.value })}
                  className="h-9 rounded-md border border-border bg-surface-2 px-2 text-sm focus:border-accent focus:outline-none"
                />
                <div className="flex items-center">
                  {s.status === "hidden" && <Badge>מוסתרת</Badge>}
                  <span className="ms-auto flex">
                    <IconButton label="הזזה למעלה" icon={<ArrowUp />} onClick={() => move(i, -1)} disabled={i === 0} />
                    <IconButton label="הזזה למטה" icon={<ArrowDown />} onClick={() => move(i, 1)} disabled={i === data.stickers.length - 1} />
                    <IconButton
                      label={s.status === "hidden" ? "הצגה" : "הסתרה"}
                      icon={s.status === "hidden" ? <Eye /> : <EyeOff />}
                      onClick={() => patch(s, { status: s.status === "hidden" ? "published" : "hidden" })}
                    />
                    <IconButton label="מחיקה" tone="danger" icon={<Trash2 />} onClick={() => setDel(s)} />
                  </span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ImageSourceSheet open={pick} onClose={() => setPick(false)} onImage={(b) => (setPick(false), setRaw(b))} title="מדבקה חדשה" />
      <BgRemoveSheet blob={raw} onClose={() => setRaw(null)} onDone={(_url, b) => upload(b)} doneLabel="העלאה לגלריה" />
      <Confirm open={!!del} title="למחוק את המדבקה?" body="היא תוסר מהגלריה לצמיתות. אפשר במקום זה להסתיר אותה." action="מחיקה" danger onConfirm={remove} onClose={() => setDel(null)} />
    </>
  );
}
