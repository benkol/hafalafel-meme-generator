import { useEffect, useRef, useState } from "react";
import { Pipette, RotateCcw } from "lucide-react";
import { Sheet } from "../ui/Overlay";
import { Button } from "../ui/Button";
import { SliderField } from "../ui/SliderField";
import { Switch } from "../ui/Switch";
import { detectBackground, hasTransparency, removeBackground, type RGB } from "./bgremove";
import { canvasToBlob, toCanvas } from "./image-prep";
import { cx } from "../lib/cx";

const hex = (c: RGB) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** Shows a user's sticker on a checkerboard with its background removed, and lets them adjust it. */
export function BgRemoveSheet({ blob, onClose, onDone }: { blob: Blob | null; onClose: () => void; onDone: (url: string) => void }) {
  const preview = useRef<HTMLCanvasElement>(null);
  const [src, setSrc] = useState<ImageData | null>(null);
  const [detected, setDetected] = useState<RGB>([255, 255, 255]);
  const [color, setColor] = useState<RGB>([255, 255, 255]);
  const [tolerance, setTolerance] = useState(12);
  const [on, setOn] = useState(true);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);

  // Load the image (max 1000 px) and detect its background.
  useEffect(() => {
    if (!blob) return void setSrc(null);
    let live = true;
    toCanvas(blob, 1000).then((c) => {
      if (!live) return;
      const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height);
      const bg = detectBackground(d);
      setSrc(d);
      setDetected(bg);
      setColor(bg);
      setTolerance(12);
      setOn(!hasTransparency(d));
    });
    return () => {
      live = false;
    };
  }, [blob]);

  // Redraw the preview whenever the settings change.
  useEffect(() => {
    const c = preview.current;
    if (!c || !src) return;
    c.width = src.width;
    c.height = src.height;
    c.getContext("2d")!.putImageData(on ? removeBackground(src, color, tolerance) : src, 0, 0);
  }, [src, color, tolerance, on]);

  const pick = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!picking || !src) return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * src.width);
    const y = Math.floor(((e.clientY - r.top) / r.height) * src.height);
    const i = (y * src.width + x) * 4;
    setColor([src.data[i], src.data[i + 1], src.data[i + 2]]);
    setOn(true);
    setPicking(false);
  };

  const done = async () => {
    if (!preview.current) return;
    setBusy(true);
    try {
      onDone(URL.createObjectURL(await canvasToBlob(preview.current)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={!!blob}
      onClose={onClose}
      title="הסרת רקע"
      footer={
        <>
          <Button variant="primary" block onClick={done} disabled={!src || busy}>
            הוספה למם
          </Button>
          <Button onClick={onClose}>ביטול</Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 pt-2">
        <div className="grid place-items-center overflow-hidden rounded-lg border border-border checkerboard">
          <canvas
            ref={preview}
            onPointerDown={pick}
            className={cx("max-h-[38dvh] max-w-full object-contain", picking && "cursor-crosshair")}
            aria-label="תצוגה מקדימה של המדבקה"
          />
        </div>
        <Switch label="הסרת רקע" hint="מזהה את צבע הרקע לפי שולי התמונה" checked={on} onChange={setOn} />
        {on && (
          <>
            <SliderField label="רגישות" value={tolerance} onChange={setTolerance} min={0} max={60} unit="%" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-2 text-sm text-fg-muted">
                צבע שמוסר
                <span className="size-6 rounded-sm ring-1 ring-border-strong ring-inset" style={{ background: hex(color) }} />
              </span>
              <Button icon={<Pipette />} onClick={() => setPicking((p) => !p)} className={cx(picking && "border-accent text-accent-text")}>
                {picking ? "לחצו על הרקע בתמונה" : "בחירת צבע אחר"}
              </Button>
              <Button variant="ghost" icon={<RotateCcw />} onClick={() => (setColor(detected), setTolerance(12))}>
                איפוס
              </Button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
