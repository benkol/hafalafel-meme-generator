import { cx } from "../lib/cx";

const SWATCHES = ["#ffffff", "#000000", "#ffd400", "#ff3b30", "#34c759", "#0a84ff", "#af52de", "#ff9500"];

/** Preset swatches + a native picker for any colour. */
export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-fg-muted">{label}</legend>
      <div className="flex flex-wrap items-center gap-1">
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={c}
            aria-pressed={value.toLowerCase() === c}
            onClick={() => onChange(c)}
            className="grid size-11 cursor-pointer place-items-center rounded-md"
          >
            <span
              className={cx(
                "size-8 rounded-sm ring-1 ring-border-strong ring-inset",
                value.toLowerCase() === c && "outline-2 outline-offset-2 outline-accent",
              )}
              style={{ background: c }}
            />
          </button>
        ))}
        <label className="grid size-11 cursor-pointer place-items-center rounded-md" title="צבע אחר">
          <span className="sr-only">צבע אחר</span>
          <span className="relative size-8 overflow-hidden rounded-sm ring-1 ring-border-strong ring-inset [background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red)]">
            <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
          </span>
        </label>
      </div>
    </fieldset>
  );
}
