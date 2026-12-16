import { useRef, useState } from "react";
import { ClipboardPaste, Link2, Upload } from "lucide-react";
import { Sheet } from "../ui/Overlay";
import { Button } from "../ui/Button";
import { TextField } from "../ui/TextField";
import { blobFromClipboard, blobFromUrl, checkImage, ImageError } from "../lib/images";

/** "Your own image": from the device, from a link, or pasted from the clipboard. */
export function ImageSourceSheet({
  open,
  onClose,
  onImage,
  title = "תמונה משלכם",
}: {
  open: boolean;
  onClose: () => void;
  onImage: (b: Blob) => void;
  title?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (get: () => Promise<Blob>) => {
    setBusy(true);
    setError("");
    try {
      const b = await get();
      setUrl("");
      onImage(b);
    } catch (e) {
      setError(e instanceof ImageError ? e.message : "משהו השתבש, נסו שוב");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={() => (setError(""), onClose())} title={title}>
      <div className="flex flex-col gap-5 pt-2">
        <Button variant="primary" size="lg" block icon={<Upload />} onClick={() => file.current?.click()} disabled={busy}>
          מהטלפון או מהמחשב
        </Button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) run(async () => checkImage(f));
          }}
        />
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (url.trim()) run(() => blobFromUrl(url));
          }}
        >
          <TextField
            label="מקישור"
            type="url"
            inputMode="url"
            dir="ltr"
            placeholder="https://..."
            icon={<Link2 />}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
          <Button type="submit" block disabled={busy || !url.trim()}>
            טעינה מהקישור
          </Button>
        </form>
        <Button block icon={<ClipboardPaste />} onClick={() => run(blobFromClipboard)} disabled={busy}>
          הדבקה מהלוח
        </Button>
        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
        <p className="text-sm text-fg-subtle">אפשר גם להדביק תמונה בכל מקום באתר עם Ctrl+V.</p>
      </div>
    </Sheet>
  );
}
