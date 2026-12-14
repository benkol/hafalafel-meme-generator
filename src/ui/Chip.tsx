import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../lib/cx";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; icon?: ReactNode };

/** Filter chip. Visual height 36px, hit area 44px via padding on the row. */
export function Chip({ selected, icon, className, children, ...rest }: Props) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        "relative inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150",
        "after:absolute after:-inset-y-1 after:inset-x-0 after:content-['']", // 44px touch target
        selected
          ? "border-accent bg-accent-soft text-accent-text"
          : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
        className,
      )}
      {...rest}
    >
      {icon && <span className="inline-flex [&>svg]:size-4" aria-hidden>{icon}</span>}
      {children}
    </button>
  );
}
