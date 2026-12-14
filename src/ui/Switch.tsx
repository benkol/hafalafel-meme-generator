import { useId } from "react";
import { cx } from "../lib/cx";

export function Switch({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <label htmlFor={id} className="flex flex-col">
        <span className="text-base text-fg">{label}</span>
        {hint && <span className="text-sm text-fg-subtle">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors duration-150",
          checked ? "bg-accent" : "bg-surface-3 ring-1 ring-border-strong ring-inset",
        )}
      >
        <span
          className={cx(
            "absolute top-1 size-5 rounded-full bg-white shadow-sm transition-[inset-inline-start] duration-150",
            checked ? "start-6" : "start-1",
          )}
        />
      </button>
    </div>
  );
}
