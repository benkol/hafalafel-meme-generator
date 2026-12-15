import { useEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, ArrowDownToLine, ArrowUpToLine, ChevronDown, ImagePlus, Plus, RefreshCw, Trash2, Upload,
} from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { ColorField } from "../ui/ColorField";
import { Segmented } from "../ui/Segmented";
import { SliderField } from "../ui/SliderField";
import { Switch } from "../ui/Switch";
import { cx } from "../lib/cx";
import { nearestWeight, WEIGHT_LABELS, type FontChoice } from "./fonts";
import type { MemeCanvas, TextObj, TextStyle } from "./meme-canvas";

export const PanelTitle = ({ children }: { children: string }) => <h2 className="text-base font-semibold">{children}</h2>;

// ---------------- Text ----------------

export function TextPanel({
  mc,
  fontOf,
  onAdd,
  onPickFont,
  onFontWeight,
}: {
  mc: MemeCanvas;
  fontOf: (family: string) => FontChoice | undefined;
  onAdd: () => void;
  onPickFont: () => void;
  onFontWeight: (t: TextObj, w: number) => void;
}) {
  const texts = mc.texts().sort((a, b) => a.top - b.top);
  const active = mc.active();
  const sel = texts.find((t) => t === active);
  texts.forEach(idOf);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        {texts.map((t, i) => (
          <TextLine
            key={idOf(t)}
            t={t}
            mc={mc}
            selected={t === sel}
            placeholder={texts.length === 2 ? (i === 0 ? "טקסט עליון" : "טקסט תחתון") : `טקסט ${i + 1}`}
          />
        ))}
        <Button icon={<Plus />} onClick={onAdd} className="self-start">
          הוספת טקסט
        </Button>
      </div>
      {sel ? (
        <TextStyleControls key={idOf(sel)} t={sel} mc={mc} font={fontOf(sel.fontFamily)} onPickFont={onPickFont} onFontWeight={onFontWeight} />
      ) : (
        texts.length > 0 && <p className="text-sm text-fg-subtle">בחרו שורת טקסט כדי לשנות גופן, גודל וצבע.</p>
      )}
    </div>
  );
}

let nextId = 1;
const idOf = (t: TextObj) => ((t as unknown as { __id?: number }).__id ??= nextId++);

function TextLine({ t, mc, selected, placeholder }: { t: TextObj; mc: MemeCanvas; selected: boolean; placeholder: string }) {
  idOf(t);
  const ref = useRef<HTMLTextAreaElement>(null);
  // Grow with the text, up to 4 lines.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  });
  return (
    <div className={cx("flex items-start gap-1 rounded-md border bg-surface-2 ps-3 transition-colors", selected ? "border-accent bg-surface" : "border-border")}>
      <textarea
        ref={ref}
        rows={1}
        dir="auto"
        aria-label={placeholder}
        placeholder={placeholder}
        value={t.text}
        onFocus={() => {
          if (mc.active() !== t) {
            mc.fc.setActiveObject(t);
            mc.fc.requestRenderAll();
            mc.onChange();
          }
        }}
        onChange={(e) => {
          mc.updateText(t, { text: e.target.value }, false);
          mc.commitSoon(700);
        }}
        className="min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-fg-subtle"
      />
      <IconButton label="מחיקת הטקסט" tone="danger" icon={<Trash2 />} onClick={() => mc.remove(t)} />
    </div>
  );
}

function TextStyleControls({
  t,
  mc,
  font,
  onPickFont,
  onFontWeight,
}: {
  t: TextObj;
  mc: MemeCanvas;
  font?: FontChoice;
  onPickFont: () => void;
  onFontWeight: (t: TextObj, w: number) => void;
}) {
  const set = (p: Partial<TextStyle>, soon = false) => {
    mc.updateText(t, p, !soon);
    if (soon) mc.commitSoon();
  };
  const weights = font?.weights ?? [400, 700];
  const weight = Number(t.fontWeight) || 400;
  const sizeMax = Math.max(200, Math.round(mc.imgW / 2));
  const shrunk = t.autoFit && Math.round(t.fontSize) < (t.baseSize ?? 0);

  return (
    <div className="flex flex-col gap-5 border-t border-border pt-5">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg-muted">גופן</span>
        <button
          type="button"
          onClick={onPickFont}
          className="flex h-12 cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-surface-2 px-3 text-start hover:border-border-strong"
        >
          <span className="truncate text-lg" style={{ fontFamily: `"${t.fontFamily}", var(--font-sans)` }}>
            {font?.label ?? t.fontLabel ?? t.fontFamily}
          </span>
          <ChevronDown className="size-5 shrink-0 text-fg-subtle" aria-hidden />
        </button>
        {font?.credit && (
          <p className="text-sm text-fg-subtle">
            עיצוב: {font.creditUrl ? <a href={font.creditUrl} target="_blank" rel="noopener noreferrer" className="underline">{font.credit}</a> : font.credit}
          </p>
        )}
      </div>

      {weights.length > 1 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-fg-muted">עובי</span>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
            {weights.map((w) => (
              <Chip key={w} selected={nearestWeight(weights, weight) === w} onClick={() => onFontWeight(t, w)}>
                {WEIGHT_LABELS[w] ?? w}
              </Chip>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <SliderField label="גודל" value={Math.round(t.baseSize ?? t.fontSize)} min={8} max={sizeMax} onChange={(v) => set({ baseSize: v }, true)} />
        <Switch
          label="התאמה אוטומטית לתיבה"
          hint={shrunk ? `הוקטן ל-${Math.round(t.fontSize)}px כדי להיכנס` : "מקטין טקסט ארוך כדי שלא ייחתך"}
          checked={!!t.autoFit}
          onChange={(v) => set({ autoFit: v })}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-fg-muted">יישור</span>
        <Segmented
          label="יישור"
          iconOnly
          value={t.textAlign as "right" | "center" | "left"}
          onChange={(v) => set({ textAlign: v })}
          options={[
            { value: "right", label: "לימין", icon: <AlignRight /> },
            { value: "center", label: "למרכז", icon: <AlignCenter /> },
            { value: "left", label: "לשמאל", icon: <AlignLeft /> },
          ]}
        />
      </div>

      <ColorField label="צבע הטקסט" value={String(t.fill)} onChange={(v) => set({ fill: v }, true)} />

      <div className="flex flex-col gap-3">
        <SliderField label="עובי מסגרת" value={Math.round(t.strokeWidth)} min={0} max={Math.max(30, Math.round((t.baseSize ?? 40) / 3))} onChange={(v) => set({ strokeWidth: v }, true)} />
        {t.strokeWidth > 0 && <ColorField label="צבע המסגרת" value={String(t.stroke ?? "#000000")} onChange={(v) => set({ stroke: v }, true)} />}
      </div>

      <Switch label="צל" checked={!!t.shadowOn} onChange={(v) => set({ shadow: v })} />

      <LayerButtons mc={mc} />
    </div>
  );
}

function LayerButtons({ mc }: { mc: MemeCanvas }) {
  return (
    <div className="flex flex-wrap gap-2 border-t border-border pt-4">
      <Button variant="ghost" icon={<ArrowUpToLine />} onClick={() => mc.bringForward()}>
        קדימה
      </Button>
      <Button variant="ghost" icon={<ArrowDownToLine />} onClick={() => mc.sendBackward()}>
        אחורה
      </Button>
      <Button variant="ghost" icon={<Trash2 />} className="text-danger-text hover:bg-danger-soft" onClick={() => mc.remove()}>
        מחיקה
      </Button>
    </div>
  );
}

// ---------------- Stickers ----------------

export type Sticker = { id: number; name: string | null; category: string | null; key: string; w: number; h: number };

let stickerCache: Promise<{ mediaBase: string; stickers: Sticker[] }> | null = null;
const loadStickers = () =>
  (stickerCache ??= fetch("/api/stickers")
    .then((r) => {
      if (!r.ok) throw new Error();
      return r.json();
    })
    .catch((e) => {
      stickerCache = null;
      throw e;
    }));

export function StickerPanel({ mc, onAdd, onOwn }: { mc: MemeCanvas; onAdd: (url: string) => void; onOwn: () => void }) {
  const [data, setData] = useState<{ mediaBase: string; stickers: Sticker[] } | null>(null);
  const [error, setError] = useState(false);
  const [cat, setCat] = useState<string | null>(null);
  useEffect(() => {
    loadStickers().then(setData, () => setError(true));
  }, []);
  const cats = [...new Set((data?.stickers ?? []).map((s) => s.category).filter((c): c is string => !!c))];
  const list = (data?.stickers ?? []).filter((s) => !cat || s.category === cat);
  const active = mc.active();

  return (
    <div className="flex flex-col gap-4">
      <Button variant="primary" icon={<Upload />} onClick={onOwn} block>
        מדבקה משלכם
      </Button>
      {active?.role === "sticker" && <LayerButtons mc={mc} />}
      {cats.length > 0 && (
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:none]">
          <Chip selected={!cat} onClick={() => setCat(null)}>
            הכל
          </Chip>
          {cats.map((c) => (
            <Chip key={c} selected={cat === c} onClick={() => setCat(c)}>
              {c}
            </Chip>
          ))}
        </div>
      )}
      {error ? (
        <p className="text-sm text-fg-muted">לא הצלחנו לטעון את המדבקות.</p>
      ) : data && !data.stickers.length ? (
        <p className="text-sm text-fg-muted">עוד אין מדבקות בגלריה. אפשר להוסיף מדבקה משלכם.</p>
      ) : (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-5 lg:grid-cols-4">
          {data
            ? list.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.name ?? undefined}
                  aria-label={s.name ? `הוספת המדבקה ${s.name}` : "הוספת מדבקה"}
                  onClick={() => onAdd(`${data.mediaBase.replace(/\/$/, "")}/${s.key}`)}
                  className="grid aspect-square cursor-pointer place-items-center rounded-md border border-border p-1.5 checkerboard hover:border-accent"
                >
                  <img src={`${data.mediaBase.replace(/\/$/, "")}/${s.key}`} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
                </button>
              ))
            : Array.from({ length: 12 }, (_, i) => <div key={i} className="aspect-square animate-pulse rounded-md bg-surface-2" />)}
        </div>
      )}
    </div>
  );
}

// ---------------- Layout ----------------

export function LayoutPanel({ mc }: { mc: MemeCanvas }) {
  const b = mc.band;
  return (
    <div className="flex flex-col gap-5">
      <Segmented
        label="פריסה"
        value={b.on ? "band" : "classic"}
        onChange={(v) => mc.setBand({ on: v === "band" })}
        options={[
          { value: "classic", label: "קלאסי" },
          { value: "band", label: "פס כיתוב למעלה" },
        ]}
      />
      <p className="text-sm text-fg-subtle">
        {b.on ? "הטקסט הראשון עבר לפס מעל התמונה, כמו ציוץ." : "טקסט על התמונה עצמה. פס כיתוב מוסיף שטח לבן מעל התמונה לכתיבה."}
      </p>
      {b.on && (
        <>
          <SliderField
            label="גובה הפס"
            value={b.height}
            min={Math.round(mc.imgH * 0.08)}
            max={Math.round(mc.imgH * 1.2)}
            onChange={(v) => mc.setBand({ height: v }, true)}
          />
          <ColorField label="צבע הפס" value={b.color} onChange={(v) => mc.setBand({ color: v })} />
        </>
      )}
    </div>
  );
}

// ---------------- Background ----------------

export function BackgroundPanel({ onReplace, onReset, canReset }: { onReplace: () => void; onReset: () => void; canReset: boolean }) {
  return (
    <div className="flex flex-col gap-3">
      <Button variant="primary" icon={<ImagePlus />} onClick={onReplace} block>
        החלפת התמונה
      </Button>
      {canReset && (
        <Button icon={<RefreshCw />} onClick={onReset} block>
          חזרה לתמונת התבנית
        </Button>
      )}
      <p className="text-sm text-fg-subtle">הטקסט והמדבקות נשארים במקומם. אפשר גם להדביק תמונה עם Ctrl+V.</p>
    </div>
  );
}
