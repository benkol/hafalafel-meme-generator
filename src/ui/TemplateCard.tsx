import type { MouseEvent } from "react";
import { Heart, Info } from "lucide-react";
import { cx } from "../lib/cx";

/** Grid card: square thumbnail, Hebrew name, favourite heart, optional info link. Whole card is the link. */
export function TemplateCard({
  href,
  thumb,
  title,
  favourite,
  onFavourite,
  onClick,
  eager,
  infoHref,
}: {
  href: string;
  thumb: string;
  title: string;
  favourite?: boolean;
  onFavourite?: () => void;
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Load the thumbnail right away (first row), instead of lazily. */
  eager?: boolean;
  /** Link to the template's info page (/t/<slug>), shown as a small ⓘ in the corner. */
  infoHref?: string;
}) {
  return (
    <div className="group relative overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-border-strong">
      <a href={href} onClick={onClick} className="block focus-visible:outline-offset-[-2px]">
        <div className="aspect-square bg-surface-2">
          <img src={thumb} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className="size-full object-cover" />
        </div>
        <div className="truncate px-2.5 py-2 text-sm font-medium" title={title}>
          {title}
        </div>
      </a>
      {infoHref && (
        <a
          href={infoHref}
          onClick={onClick}
          aria-label={`מידע על התבנית ${title}`}
          title="מידע על התבנית"
          className="absolute start-1 top-1 grid size-11 place-items-center"
        >
          <span className="grid size-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Info className="size-[18px]" aria-hidden />
          </span>
        </a>
      )}
      {onFavourite && (
        <button
          type="button"
          onClick={onFavourite}
          aria-pressed={favourite}
          aria-label={favourite ? "הסרה מהמועדפים" : "הוספה למועדפים"}
          className="absolute end-1 top-1 grid size-11 cursor-pointer place-items-center"
        >
          <span className="grid size-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
            <Heart className={cx("size-[18px]", favourite && "fill-current")} aria-hidden />
          </span>
        </button>
      )}
    </div>
  );
}
