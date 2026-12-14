import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { IconButton } from "./Button";
import { cx } from "../lib/cx";

/**
 * Bottom sheet on phones, centred dialog from 640px up. Built on <dialog> for focus trapping,
 * Escape to close and correct screen reader semantics.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  variant = "sheet",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  variant?: "sheet" | "dialog";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const sheet = variant === "sheet";
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label={title}
      className={cx(
        "m-0 max-h-[85dvh] w-full max-w-none overflow-hidden bg-surface p-0 text-fg shadow-overlay backdrop:bg-overlay backdrop:animate-fade-in",
        sheet
          ? "mt-auto rounded-t-xl animate-sheet-in sm:m-auto sm:max-w-md sm:rounded-xl sm:animate-pop-in"
          : "m-auto max-w-[calc(100vw-2rem)] rounded-xl animate-pop-in sm:max-w-md",
      )}
    >
      <div className="flex max-h-[85dvh] flex-col">
        {sheet && <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-border-strong sm:hidden" aria-hidden />}
        <header className="flex items-center justify-between gap-2 ps-5 pe-2 pt-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <IconButton label="סגירה" icon={<X />} onClick={onClose} />
        </header>
        <div className="overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <footer className="flex gap-2 border-t border-border px-5 pt-3 safe-bottom">{footer}</footer>}
      </div>
    </dialog>
  );
}
