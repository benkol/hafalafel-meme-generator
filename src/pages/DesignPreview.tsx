import { useState, type ReactNode } from "react";
import {
  AlignCenter, AlignLeft, AlignRight, Copy, Download, Image as ImageIcon, LayoutTemplate, Link2, Moon, Plus,
  Redo2, Search, Share2, Smile, Sun, SunMoon, Trash2, Type, Undo2, Upload, Wand2, Bold,
} from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { Chip } from "../ui/Chip";
import { Segmented } from "../ui/Segmented";
import { SliderField } from "../ui/SliderField";
import { ColorField } from "../ui/ColorField";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { Sheet } from "../ui/Overlay";
import { useToast } from "../ui/Toast";
import { TemplateCard } from "../ui/TemplateCard";
import { useTheme, type ThemePref } from "../lib/theme";
import { cx } from "../lib/cx";

import logo from "../assets/logo.svg";
import t3 from "./preview-assets/t3.webp";
import t8 from "./preview-assets/t8.webp";
import t19 from "./preview-assets/t19.webp";
import t20 from "./preview-assets/t20.webp";
import t28 from "./preview-assets/t28.webp";
import t39 from "./preview-assets/t39.webp";
import t48 from "./preview-assets/t48.webp";
import t55 from "./preview-assets/t55.webp";
import editorBg from "./preview-assets/editor-bg.webp";

const SAMPLE = [
  { id: 48, title: "ילד הצלחה", src: t48 },
  { id: 3, title: "חייזרים עתיקים", src: t3 },
  { id: 8, title: "בריאן חסר המזל", src: t8 },
  { id: 28, title: "מטריקס מורפיאוס / מה אם הייתי אומר לך", src: t28 },
  { id: 19, title: "פריי לא בטוח", src: t19 },
  { id: 55, title: "וונקה מתנשא", src: t55 },
  { id: 39, title: "פילוסורפטור", src: t39 },
  { id: 20, title: "גרג בחור טוב", src: t20 },
];
const FILTERS = ["הכל", "טרנדי השבוע", "חדשים", "ישראלי", "עולמי", "מועדפים", "שימשתי לאחרונה"];

const COLOR_TOKENS: Array<[string, string, string]> = [
  ["bg", "--bg", "רקע העמוד"],
  ["surface", "--surface", "כרטיסים ופאנלים"],
  ["surface-2", "--surface-2", "שדות, ריחוף"],
  ["canvas", "--canvas-bg", "מאחורי הקנבס"],
  ["border", "--border", "מסגרות"],
  ["fg", "--fg", "טקסט"],
  ["fg-muted", "--fg-muted", "טקסט משני"],
  ["accent", "--accent", "פעולה ראשית, נבחר"],
  ["accent-soft", "--accent-soft", "רקע לפריט נבחר"],
  ["accent-text", "--accent-text", "קישורים, תווית נבחרת"],
  ["highlight", "--highlight", "סימון טקסט"],
  ["danger", "--danger", "מחיקה בלבד"],
];

const LOGO_COLORS: Array<[string, string]> = [
  ["#d87c29", "פלאפל"],
  ["#aed3ee", "שמיים"],
  ["#d1b72c", "שפת הקערה"],
  ["#fcf09a", "קערה"],
];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-t border-border py-8">
      <div>
        <h2 className="text-xl font-semibold">{title}</h2>
        {note && <p className="mt-1 max-w-2xl text-sm text-fg-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-lg border border-border bg-surface p-4", className)}>{children}</div>;
}

export default function DesignPreview() {
  const [theme, setTheme] = useTheme();
  const toast = useToast();
  const [filter, setFilter] = useState("הכל");
  const [align, setAlign] = useState<"right" | "center" | "left">("center");
  const [size, setSize] = useState(48);
  const [stroke, setStroke] = useState(4);
  const [fill, setFill] = useState("#ffffff");
  const [autoFit, setAutoFit] = useState(true);
  const [shadow, setShadow] = useState(false);
  const [favs, setFavs] = useState<number[]>([48]);
  const [sheet, setSheet] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [tab, setTab] = useState("text");

  return (
    <div className="min-h-dvh bg-bg">
      {/* top bar */}
      <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-2.5">
            <img src={logo} alt="" width={44} height={44} className="size-11 shrink-0" />
            <div className="leading-tight">
              <div className="font-semibold">מחולל הממים של הפלאפל</div>
              <div className="text-sm text-fg-subtle">מערכת עיצוב · תצוגה מקדימה</div>
            </div>
          </div>
          <Segmented<ThemePref>
            label="ערכת צבעים"
            iconOnly
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "בהיר", icon: <Sun /> },
              { value: "system", label: "לפי המכשיר", icon: <SunMoon /> },
              { value: "dark", label: "כהה", icon: <Moon /> },
            ]}
          />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24">
        <div className="py-10">
          <h1 className="text-2xl font-bold">צבעי הלוגו</h1>
          <p className="mt-2 max-w-2xl text-base text-fg-muted">
            הצבעים נלקחו מהלוגו: כתום פלאפל לפעולה הראשית ולפריט הנבחר, תכלת השמיים מאחורי הקנבס, צהוב הקערה לסימון טקסט, וניטרליים חמימים לרקע. אדום רק למחיקה, מסגרות
            דקות בלי צלליות, פינות 12px וריווח של 8px. כל השליטה בעברית, מימין לשמאל, עם אייקון ותווית.
          </p>
        </div>

        <Section title="מהלוגו" note="ארבעת הצבעים שבלוגו. הכתום מועמק מעט בבהיר כדי שטקסט לבן עליו יעמוד ב־4.5:1, ובכהה הוא בהיר יותר עם טקסט כהה.">
          <div className="flex flex-wrap items-center gap-4">
            <img src={logo} alt="" width={88} height={88} className="size-22" />
            {LOGO_COLORS.map(([hex, name]) => (
              <div key={hex} className="flex items-center gap-2">
                <span className="size-10 rounded-md ring-1 ring-border ring-inset" style={{ background: hex }} />
                <div className="leading-tight">
                  <div className="text-sm font-medium">{name}</div>
                  <div className="ltr-nums text-start font-mono text-sm text-fg-subtle">{hex}</div>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* SCREENS */}
        <Section title="מסכים לדוגמה" note="טלפון, 390px. כך ייראו המסך הראשי והעורך.">
          <div className="flex flex-wrap justify-center gap-8 lg:justify-start">
            {/* home */}
            <PhoneFrame label="מסך ראשי">
              <div className="flex h-full flex-col bg-bg">
                <div className="border-b border-border bg-surface px-3 pt-3 pb-2">
                  <TextField label="חיפוש תבנית" hideLabel placeholder="חיפוש תבנית, למשל ״ביבי״" icon={<Search />} />
                  <div className="-mx-3 mt-2 flex gap-2 overflow-x-auto px-3 py-1 [scrollbar-width:none]">
                    {FILTERS.map((f) => (
                      <Chip key={f} selected={f === filter} onClick={() => setFilter(f)}>
                        {f}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="grid flex-1 grid-cols-3 content-start gap-2 overflow-y-auto p-3">
                  <button
                    type="button"
                    onClick={() => setSheet(true)}
                    className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-surface text-sm font-medium text-fg-muted hover:text-fg"
                  >
                    <Plus className="size-6" aria-hidden />
                    תמונה משלכם
                  </button>
                  {SAMPLE.map((t) => (
                    <TemplateCard
                      key={t.id}
                      href="#"
                      thumb={t.src}
                      title={t.title}
                      favourite={favs.includes(t.id)}
                      onFavourite={() => setFavs((f) => (f.includes(t.id) ? f.filter((x) => x !== t.id) : [...f, t.id]))}
                    />
                  ))}
                </div>
              </div>
            </PhoneFrame>

            {/* editor */}
            <PhoneFrame label="עורך">
              <div className="flex h-full flex-col bg-bg">
                <div className="flex h-14 items-center justify-between border-b border-border bg-surface px-1.5">
                  <div className="flex">
                    <IconButton label="ביטול" icon={<Undo2 />} />
                    <IconButton label="ביצוע מחדש" icon={<Redo2 />} disabled />
                  </div>
                  <span className="truncate text-base font-semibold">ילד הצלחה</span>
                  <IconButton label="הורדה" icon={<Download />} onClick={() => toast("התמונה נשמרה")} />
                </div>
                <div className="grid flex-1 place-items-center bg-canvas p-3">
                  <div className="relative w-full">
                    <img src={editorBg} alt="" className="w-full rounded-sm" />
                    <div
                      className="absolute inset-x-[8%] top-[5%] rounded-[2px] border-2 border-accent text-center"
                      style={{ fontSize: 22, fontWeight: 900, color: fill, WebkitTextStroke: `${stroke / 2}px #000`, paintOrder: "stroke", lineHeight: 1.1, padding: "4px 6px", textAlign: align }}
                    >
                      כשהקוד עובד בפעם הראשונה
                      <span className="absolute -start-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-accent bg-white" />
                      <span className="absolute -end-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full border-2 border-accent bg-white" />
                    </div>
                    <div
                      className="absolute inset-x-[8%] bottom-[5%] text-center"
                      style={{ fontSize: 22, fontWeight: 900, color: "#fff", WebkitTextStroke: "2px #000", paintOrder: "stroke", lineHeight: 1.1 }}
                    >
                      בלי אף באג
                    </div>
                  </div>
                </div>
                <div className="border-t border-border bg-surface px-4 pt-3 pb-2">
                  <SliderField label="גודל" value={size} onChange={setSize} min={8} max={200} />
                </div>
                <nav aria-label="כלים" className="grid grid-cols-4 border-t border-border bg-surface">
                  {[
                    ["text", "טקסט", <Type />],
                    ["stickers", "מדבקות", <Smile />],
                    ["layout", "פריסה", <LayoutTemplate />],
                    ["bg", "רקע", <ImageIcon />],
                  ].map(([k, l, i]) => (
                    <button
                      key={k as string}
                      type="button"
                      onClick={() => setTab(k as string)}
                      aria-current={tab === k}
                      className={cx(
                        "flex h-14 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium [&>svg]:size-5",
                        tab === k ? "text-accent-text" : "text-fg-muted",
                      )}
                    >
                      {i}
                      {l}
                    </button>
                  ))}
                </nav>
                <div className="flex gap-2 border-t border-border bg-surface px-3 pt-2 pb-3">
                  <Button variant="primary" icon={<Share2 />} className="flex-1" onClick={() => toast("נפתח חלון השיתוף")}>
                    שיתוף
                  </Button>
                  <IconButton label="העתקה" icon={<Copy />} onClick={() => toast("התמונה הועתקה")} />
                  <IconButton label="קישור לשיתוף" icon={<Link2 />} />
                </div>
              </div>
            </PhoneFrame>
          </div>
        </Section>

        {/* COLOURS */}
        <Section title="צבעים" note="אותם שמות בבהיר ובכהה. החליפו ערכה למעלה כדי לראות את שתיהן. כל טקסט עומד ביחס ניגודיות 4.5:1 לפחות.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {COLOR_TOKENS.map(([name, v, use]) => (
              <div key={name} className="overflow-hidden rounded-lg border border-border bg-surface">
                <div className="h-16 border-b border-border" style={{ background: `var(${v})` }} />
                <div className="p-3">
                  <div className="ltr-nums text-start font-mono text-sm">{name}</div>
                  <div className="text-sm text-fg-muted">{use}</div>
                </div>
              </div>
            ))}
          </div>
        </Section>

        {/* TYPE */}
        <Section title="טיפוגרפיה" note="Heebo לכל הממשק, בסיס 16px. גופני הממים מופיעים רק בבוחר הגופנים, כל אחד בצורתו.">
          <Panel className="flex flex-col gap-3">
            <div className="text-2xl font-bold">כותרת עמוד 28 · מחולל הממים</div>
            <div className="text-xl font-semibold">כותרת אזור 22 · תבניות טרנדיות</div>
            <div className="text-lg font-medium">כותרת כרטיס 18 · ילד הצלחה</div>
            <div className="text-base">טקסט רגיל 16 · בחרו תבנית, כתבו טקסט ושתפו בוואטסאפ. Success Kid 2026</div>
            <div className="text-sm text-fg-muted">טקסט משני 14 · השתמשו בה 2,263 פעמים</div>
          </Panel>
        </Section>

        {/* CONTROLS */}
        <Section title="כפתורים" note="כפתור ראשי אחד בכל מסך. כל כפתור עם אייקון ותווית; כפתורי אייקון בלבד מקבלים תווית נגישה וטולטיפ. אזור לחיצה 44px לפחות.">
          <Panel className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<Plus />}>צרו מם</Button>
            <Button icon={<Upload />}>העלאת תמונה</Button>
            <Button variant="ghost" icon={<Link2 />}>מקישור</Button>
            <Button variant="danger" icon={<Trash2 />}>מחיקה</Button>
            <Button variant="primary" disabled>לא זמין</Button>
            <span className="mx-2 h-8 w-px bg-border" aria-hidden />
            <IconButton label="ביטול" icon={<Undo2 />} />
            <IconButton label="מודגש" icon={<Bold />} active />
            <IconButton label="מחיקת שורה" icon={<Trash2 />} tone="danger" />
          </Panel>
        </Section>

        <Section title="סרגל טקסט" note="נפתח כשבוחרים תיבת טקסט. בטלפון הוא נפתח כגיליון תחתון.">
          <Panel className="grid gap-6 md:grid-cols-2">
            <div className="flex flex-col gap-5">
              <SliderField label="גודל טקסט" value={size} onChange={setSize} min={8} max={200} />
              <Switch label="התאמה אוטומטית לתיבה" hint="הטקסט קטן כדי להיכנס בתיבה" checked={autoFit} onChange={setAutoFit} />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-fg-muted">יישור</span>
                <Segmented
                  label="יישור"
                  iconOnly
                  value={align}
                  onChange={setAlign}
                  options={[
                    { value: "right", label: "ימין", icon: <AlignRight /> },
                    { value: "center", label: "מרכז", icon: <AlignCenter /> },
                    { value: "left", label: "שמאל", icon: <AlignLeft /> },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-col gap-5">
              <ColorField label="צבע טקסט" value={fill} onChange={setFill} />
              <SliderField label="עובי קו מתאר" value={stroke} onChange={setStroke} min={0} max={20} />
              <Switch label="צל" checked={shadow} onChange={setShadow} />
            </div>
          </Panel>
        </Section>

        <Section title="שדות" note="תווית תמיד גלויה (בחיפוש היא מוסתרת ונקראת על ידי קורא מסך). שגיאה מופיעה מתחת לשדה.">
          <Panel className="grid gap-4 md:grid-cols-2">
            <TextField label="שם בעברית" placeholder="למשל: ילד הצלחה" />
            <TextField label="קישור לתמונה" placeholder="https://" error="זה לא נראה כמו קישור לתמונה" dir="ltr" />
          </Panel>
        </Section>

        <Section title="גיליון, חלון ומשוב" note="גיליון תחתון בטלפון, חלון במרכז במחשב. הודעה קצרה בתחתית אחרי פעולה.">
          <Panel className="flex flex-wrap gap-3">
            <Button icon={<ImageIcon />} onClick={() => setSheet(true)}>גיליון: תמונה משלכם</Button>
            <Button icon={<Trash2 />} onClick={() => setDialog(true)}>חלון אישור</Button>
            <Button icon={<Copy />} onClick={() => toast("התמונה הועתקה")}>הודעה</Button>
            <Button icon={<Wand2 />} onClick={() => toast("לא הצלחנו להסיר את הרקע", "error")}>הודעת שגיאה</Button>
          </Panel>
          <Panel>
            <div className="mb-2 text-sm font-medium text-fg-muted">רקע שקוף (הסרת רקע ממדבקה)</div>
            <div className="checkerboard grid h-32 place-items-center rounded-md">
              <Smile className="size-16 text-fg" aria-hidden />
            </div>
          </Panel>
        </Section>
      </main>

      <Sheet open={sheet} onClose={() => setSheet(false)} title="תמונה משלכם">
        <div className="flex flex-col gap-2 pt-2">
          <Button block size="lg" variant="primary" icon={<Upload />}>מהטלפון או מהמחשב</Button>
          <Button block size="lg" icon={<Link2 />}>מקישור</Button>
          <Button block size="lg" icon={<Copy />}>הדבקה מהלוח</Button>
        </div>
      </Sheet>
      <Sheet
        open={dialog}
        variant="dialog"
        onClose={() => setDialog(false)}
        title="למחוק את השורה?"
        footer={
          <>
            <Button variant="danger" icon={<Trash2 />} className="flex-1" onClick={() => setDialog(false)}>מחיקה</Button>
            <Button className="flex-1" onClick={() => setDialog(false)}>ביטול</Button>
          </>
        }
      >
        <p className="pt-1 text-base text-fg-muted">אפשר לבטל עם ״ביטול״ בסרגל העליון.</p>
      </Sheet>
    </div>
  );
}

function PhoneFrame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className="h-[760px] w-[390px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[28px] border border-border-strong bg-surface">{children}</div>
      <figcaption className="text-sm text-fg-muted">{label}</figcaption>
    </figure>
  );
}
