import type { ReactNode } from "react";
import { cx } from "../lib/cx";

type Option<T extends string> = { value: T; label: string; icon?: ReactNode };

/** Segmented control, e.g. text alignment. Icon-only options keep their label for screen readers. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  iconOnly,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Option<T>[];
  label: string;
  iconOnly?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex h-11 rounded-md bg-surface-2 p-1">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={iconOnly ? o.label : undefined}
            title={iconOnly ? o.label : undefined}
            onClick={() => onChange(o.value)}
            className={cx(
              "inline-flex min-w-11 cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 text-sm font-medium transition-colors duration-150 [&>svg]:size-[18px]",
              on ? "bg-surface text-fg shadow-[0_0_0_1px_var(--border-strong)]" : "text-fg-muted hover:text-fg",
            )}
          >
            {o.icon}
            {!iconOnly && o.label}
          </button>
        );
      })}
    </div>
  );
}
