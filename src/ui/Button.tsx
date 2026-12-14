import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cx } from "../lib/cx";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-accent-fg hover:bg-accent-hover active:bg-accent-pressed",
  secondary: "bg-surface text-fg border border-border-strong hover:bg-surface-2 active:bg-surface-3",
  ghost: "text-fg hover:bg-surface-2 active:bg-surface-3",
  danger: "bg-danger text-danger-fg hover:bg-danger-hover",
};
const sizes: Record<Size, string> = {
  md: "h-11 px-4 gap-2 text-base",
  lg: "h-12 px-5 gap-2.5 text-base",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
  block?: boolean;
};

/** Icon + Hebrew label. One primary button per screen. */
export function Button({ variant = "secondary", size = "md", icon, block, className, children, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex select-none items-center justify-center rounded-md font-medium whitespace-nowrap",
        "cursor-pointer transition-colors duration-150 disabled:pointer-events-none disabled:opacity-45",
        variants[variant],
        sizes[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {icon && <span className="-ms-0.5 inline-flex shrink-0 [&>svg]:size-5" aria-hidden>{icon}</span>}
      {children}
    </button>
  );
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string; // required: used for aria-label and the tooltip
  icon: ReactNode;
  active?: boolean;
  tone?: "default" | "danger";
};

/** 44×44 hit area. Always labelled; the label shows as a tooltip on desktop. */
export function IconButton({ label, icon, active, tone = "default", className, ...rest }: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cx(
        "inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors duration-150 [&>svg]:size-5",
        "disabled:pointer-events-none disabled:opacity-45",
        active ? "bg-accent-soft text-accent-text" : tone === "danger" ? "text-danger-text hover:bg-danger-soft" : "text-fg hover:bg-surface-2 active:bg-surface-3",
        className,
      )}
      {...rest}
    >
      {icon}
    </button>
  );
}
