import { useId } from "react";

/**
 * Slider + number field, kept in sync. Used for text size (8–200), outline width, band height...
 * The number field accepts any value in range; the slider is for quick changes.
 */
export function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = "px",
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}) {
  const id = useId();
  const clamp = (v: number) => Math.min(max, Math.max(min, v));
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-fg-muted">
        {label}
      </label>
      <div className="flex items-center gap-3">
        <input
          type="range"
          aria-labelledby={id}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="studio-range h-11 flex-1 cursor-pointer"
          style={{ ["--pct" as string]: `${pct}%` }}
        />
        <div className="flex h-11 w-[5.5rem] items-center rounded-md border border-border bg-surface-2 focus-within:border-accent">
          <input
            id={id}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => e.target.value !== "" && onChange(clamp(Number(e.target.value)))}
            className="h-full w-full min-w-0 bg-transparent ps-2.5 text-base outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
          />
          <span className="pe-2.5 text-sm text-fg-subtle" aria-hidden>
            {unit}
          </span>
        </div>
      </div>
    </div>
  );
}
