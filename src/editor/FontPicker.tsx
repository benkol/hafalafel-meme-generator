import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Search } from "lucide-react";
import { Sheet } from "../ui/Overlay";
import { Switch } from "../ui/Switch";
import { GOOGLE_FONTS, googleChoice, previewFont, type FontChoice } from "./fonts";
import { normalize } from "../lib/catalog";
import { cx } from "../lib/cx";

const LIMIT = 120;

/** Font list with search and a "Hebrew only" filter (on by default). Each font is shown in its own face. */
export function FontPicker({
  open,
  onClose,
  pinned,
  value,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  pinned: FontChoice[];
  value: string;
  onPick: (f: FontChoice) => void;
}) {
  const [q, setQ] = useState("");
  const [hebrew, setHebrew] = useState(true);

  const list = useMemo(() => {
    const words = normalize(q).split(" ").filter(Boolean);
    const match = (f: FontChoice) => words.every((w) => normalize(`${f.label} ${f.family}`).includes(w));
    const pinnedNames = new Set(pinned.map((p) => p.family));
    const rest = GOOGLE_FONTS.filter((g) => (!hebrew || g.he) && !pinnedNames.has(g.f)).map(googleChoice);
    return [...pinned.filter(match), ...rest.filter(match)];
  }, [q, hebrew, pinned]);

  return (
    <Sheet open={open} onClose={onClose} title="גופן">
      <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-1 bg-surface px-5 pt-2 pb-2">
        <div className="flex h-12 items-center gap-2 rounded-md border border-border bg-surface-2 px-3 focus-within:border-accent focus-within:bg-surface">
          <Search className="size-5 text-fg-subtle" aria-hidden />
          <input
            type="search"
            aria-label="חיפוש גופן"
            placeholder="חיפוש גופן"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-fg-subtle"
          />
        </div>
        <Switch label="רק גופנים עם עברית" checked={hebrew} onChange={setHebrew} />
      </div>
      <ul className="flex flex-col" role="listbox" aria-label="גופנים">
        {list.slice(0, LIMIT).map((f) => (
          <FontRow key={f.family} font={f} selected={f.family === value} onPick={() => (onPick(f), onClose())} />
        ))}
      </ul>
      {list.length > LIMIT && <p className="py-3 text-center text-sm text-fg-subtle">ועוד {list.length - LIMIT} גופנים. הקלידו שם כדי למצוא.</p>}
      {!list.length && <p className="py-8 text-center text-fg-muted">לא נמצא גופן בשם הזה.</p>}
    </Sheet>
  );
}

function FontRow({ font, selected, onPick }: { font: FontChoice; selected: boolean; onPick: () => void }) {
  const ref = useRef<HTMLLIElement>(null);
  const sample = font.hebrew ? `${font.label} אבג` : font.label;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => {
      if (e[0].isIntersecting) {
        previewFont(font, sample);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [font, sample]);
  return (
    <li ref={ref} role="option" aria-selected={selected}>
      <button
        type="button"
        onClick={onPick}
        className={cx(
          "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 text-start transition-colors",
          selected ? "bg-accent-soft text-accent-text" : "hover:bg-surface-2",
        )}
      >
        <span className="truncate text-xl" style={{ fontFamily: `"${font.family}", var(--font-sans)` }} dir="auto">
          {sample}
        </span>
        {selected && <Check className="size-5 shrink-0" aria-hidden />}
      </button>
    </li>
  );
}
