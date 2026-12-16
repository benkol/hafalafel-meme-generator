import type { ReactNode } from "react";
import { Sheet } from "../ui/Overlay";
import { Button } from "../ui/Button";
import { cx } from "../lib/cx";

export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "accent" | "danger" | "success"; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap",
        tone === "accent" && "bg-accent-soft text-accent-text",
        tone === "danger" && "bg-danger-soft text-danger-text",
        tone === "success" && "bg-surface-2 text-success",
        tone === "neutral" && "bg-surface-2 text-fg-muted",
      )}
    >
      {children}
    </span>
  );
}

export const STATUS_LABEL: Record<string, [string, "neutral" | "accent" | "danger" | "success"]> = {
  published: ["פורסם", "success"],
  hidden: ["מוסתר", "neutral"],
  pending: ["ממתין", "accent"],
  rejected: ["נדחה", "danger"],
};

/** Confirmation for things that can't be undone. */
export function Confirm({
  open,
  title,
  body,
  action,
  danger,
  onConfirm,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  body?: string;
  action: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      variant="dialog"
      footer={
        <>
          <Button variant={danger ? "danger" : "primary"} block onClick={onConfirm}>
            {action}
          </Button>
          <Button onClick={onClose}>ביטול</Button>
        </>
      }
    >
      {body && <p className="pt-1 text-fg-muted">{body}</p>}
      {children}
    </Sheet>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-border-strong p-10 text-center text-fg-muted">{children}</p>;
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
