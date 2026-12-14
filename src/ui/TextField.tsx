import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "../lib/cx";

type Props = InputHTMLAttributes<HTMLInputElement> & { label: string; hideLabel?: boolean; icon?: ReactNode; hint?: string; error?: string };

/** Labelled input. Labels are always present (visually hidden when hideLabel). Error shows under the field. */
export function TextField({ label, hideLabel, icon, hint, error, className, ...rest }: Props) {
  const id = useId();
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className={cx("text-sm font-medium text-fg-muted", hideLabel && "sr-only")}>
        {label}
      </label>
      <div
        className={cx(
          "flex h-12 items-center gap-2 rounded-md border bg-surface-2 px-3 transition-colors focus-within:bg-surface",
          error ? "border-danger" : "border-border focus-within:border-accent",
        )}
      >
        {icon && <span className="text-fg-subtle [&>svg]:size-5" aria-hidden>{icon}</span>}
        <input
          id={id}
          aria-invalid={!!error}
          aria-describedby={error || hint ? `${id}-d` : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-subtle"
          {...rest}
        />
      </div>
      {(error || hint) && (
        <p id={`${id}-d`} className={cx("text-sm", error ? "text-danger-text" : "text-fg-subtle")}>
          {error || hint}
        </p>
      )}
    </div>
  );
}
