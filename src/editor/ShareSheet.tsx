import { useEffect, useRef, useState } from "react";
import { Check, Copy, Image as ImageIcon, Link2, Loader2, Share2 } from "lucide-react";
import { Sheet } from "../ui/Overlay";
import { Button } from "../ui/Button";
import { copyText, shareTargets } from "../lib/share";

export type LinkState = { status: "idle" | "creating" } | { status: "ready"; url: string } | { status: "error"; message: string };

const SHARE_TEXT = "תראו את המם שהכנתי";

/** Share the meme as a short link (default) or as an image file. */
export function ShareSheet({
  open,
  onClose,
  link,
  onRetry,
  onShareImage,
  busyImage,
}: {
  open: boolean;
  onClose: () => void;
  link: LinkState;
  onRetry: () => void;
  onShareImage: () => void;
  busyImage: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setCopied(false), [link]);

  const url = link.status === "ready" ? link.url : "";
  const canNative = typeof navigator.share === "function";

  async function copy() {
    if (await copyText(url)) setCopied(true);
    else input.current?.select();
  }

  async function nativeShare() {
    try {
      await navigator.share({ url, text: SHARE_TEXT });
    } catch {
      /* cancelled */
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="שיתוף המם">
      <div className="flex flex-col gap-4 pt-2">
        {link.status === "creating" || link.status === "idle" ? (
          <div className="flex h-24 items-center justify-center gap-2 text-fg-muted" role="status">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            יוצרים קישור…
          </div>
        ) : link.status === "error" ? (
          <div className="flex flex-col gap-3">
            <p role="alert" className="text-sm text-danger-text">
              {link.message}
            </p>
            <Button block onClick={onRetry}>
              נסו שוב
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="share-link" className="text-sm font-medium text-fg-muted">
                קישור למם
              </label>
              <div className="flex gap-2">
                <div className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-surface-2 px-3">
                  <Link2 className="size-5 shrink-0 text-fg-subtle" aria-hidden />
                  <input
                    id="share-link"
                    ref={input}
                    readOnly
                    dir="ltr"
                    value={url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-full min-w-0 flex-1 bg-transparent text-base outline-none"
                  />
                </div>
                <Button variant="primary" size="lg" icon={copied ? <Check /> : <Copy />} onClick={copy}>
                  {copied ? "הועתק" : "העתקה"}
                </Button>
              </div>
            </div>
            {canNative && (
              <Button size="lg" block icon={<Share2 />} onClick={nativeShare}>
                שליחת הקישור…
              </Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              {shareTargets(url, SHARE_TEXT).map((t) => (
                <a
                  key={t.name}
                  href={t.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center justify-center rounded-md border border-border-strong bg-surface font-medium hover:bg-surface-2 active:bg-surface-3"
                >
                  {t.name}
                </a>
              ))}
            </div>
            <p className="text-sm text-fg-subtle">מי שיפתח את הקישור יראה את המם ויוכל ליצור מם משלו.</p>
          </>
        )}
        <div className="border-t border-border pt-4">
          <Button
            variant="ghost"
            block
            icon={busyImage ? <Loader2 className="animate-spin" /> : <ImageIcon />}
            onClick={onShareImage}
            disabled={busyImage}
          >
            שליחה כתמונה במקום קישור
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
