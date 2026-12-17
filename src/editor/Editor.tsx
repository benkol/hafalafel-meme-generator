import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import {
  ArrowRight, Copy, Download, Image as ImageIcon, Info, LayoutTemplate, Loader2, Redo2, Share2, Smile, Type, Undo2,
} from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { ThemeSwitch } from "../components/AppHeader";
import { ImageSourceSheet } from "../components/ImageSourceSheet";
import { fullUrl, titleOf, useCatalog, type Template } from "../lib/catalog";
import { recents, track } from "../lib/local";
import { blobFromPaste, takePendingImage } from "../lib/images";
import { linkClick, navigate } from "../lib/router";
import { cx } from "../lib/cx";
import { MemeCanvas, type TextObj } from "./meme-canvas";
import { FALLBACK, GOOGLE_FONTS, googleChoice, loadFont, loadPinnedFonts, nearestWeight, type FontChoice } from "./fonts";
import { prepareBackground } from "./image-prep";
import { FontPicker } from "./FontPicker";
import { BgRemoveSheet } from "./BgRemoveSheet";
import { ShareSheet, type LinkState } from "./ShareSheet";
import { createShareLink, ShareError } from "../lib/share";
import { BackgroundPanel, LayoutPanel, PanelTitle, StickerPanel, TextPanel } from "./panels";

type Tab = "text" | "stickers" | "layout" | "background";
const TABS: Array<[Tab, string, ReactNode]> = [
  ["text", "טקסט", <Type key="t" />],
  ["stickers", "מדבקות", <Smile key="s" />],
  ["layout", "פריסה", <LayoutTemplate key="l" />],
  ["background", "רקע", <ImageIcon key="b" />],
];

export default function Editor({ slug }: { slug?: string }) {
  const toast = useToast();
  const { data: catalog, error: catalogError } = useCatalog();
  const template: Template | undefined = slug ? catalog?.bySlug.get(slug) : undefined;

  // An old link to a template that was merged into another one.
  useEffect(() => {
    if (template && slug && template.slug !== slug) navigate(`/edit/${encodeURIComponent(template.slug)}`, { replace: true });
  }, [template, slug]);

  const canvasEl = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [mc, setMc] = useState<MemeCanvas | null>(null);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [tab, setTab] = useState<Tab>("text");
  const [mobileOpen, setMobileOpen] = useState(true);
  const [fontOpen, setFontOpen] = useState(false);
  const [bgSheet, setBgSheet] = useState(false);
  const [stickerSheet, setStickerSheet] = useState(false);
  const [stickerBlob, setStickerBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState<"" | "download" | "share" | "copy">("");
  const [shareOpen, setShareOpen] = useState(false);
  const [link, setLink] = useState<LinkState>({ status: "idle" });
  // An unchanged meme reuses its share link instead of saving another copy.
  const linkFor = useRef<{ key: string; url: string } | null>(null);
  const [pinned, setPinned] = useState<FontChoice[]>([]);
  const defaultFont = useRef<FontChoice>(FALLBACK);

  // Fonts the canvas may reference, by canvas family name.
  const fontIndex = useMemo(() => {
    const m = new Map<string, FontChoice>();
    for (const g of GOOGLE_FONTS) m.set(g.f, googleChoice(g));
    for (const p of pinned) m.set(p.family, p);
    return m;
  }, [pinned]);
  const fontOf = useCallback((family: string) => fontIndex.get(family), [fontIndex]);

  // Create the Fabric canvas once.
  useEffect(() => {
    const m = new MemeCanvas(canvasEl.current!);
    m.onChange = rerender;
    setMc(m);
    const ro = new ResizeObserver(([e]) => m.resize(e.contentRect.width, e.contentRect.height));
    ro.observe(stage.current!);
    return () => {
      ro.disconnect();
      m.dispose();
    };
  }, []);

  // Load the background and the default text lines.
  useEffect(() => {
    if (!mc) return;
    let source: { url: string; cors: boolean } | null = null;
    let own: Blob | null = null;
    if (slug) {
      if (catalogError) return setStatus("error");
      if (!catalog) return;
      if (!template) return setStatus("error");
      source = { url: fullUrl(catalog, template), cors: true };
    } else {
      own = takePendingImage();
      if (!own) return navigate("/", { replace: true });
    }
    let live = true;
    (async () => {
      try {
        const fonts = await loadPinnedFonts();
        if (!live) return;
        setPinned(fonts.pinned);
        let font = fonts.defaultFont;
        const w = font.weights.includes(700) ? 700 : nearestWeight(font.weights, 700);
        if (!(await loadFont(font, w))) {
          font = FALLBACK;
          await loadFont(font, 800);
        }
        defaultFont.current = font;
        const url = source ? source.url : await prepareBackground(own!);
        await mc.setBackground(url, !!source);
        if (!live) return;
        const weight = font === FALLBACK ? 800 : w;
        mc.addText({ fontFamily: font.family, fontWeight: weight, fontLabel: font.label }, "top", false);
        mc.addText({ fontFamily: font.family, fontWeight: weight, fontLabel: font.label }, "bottom", false);
        mc.resetHistory();
        setStatus("ready");
        if (template) {
          recents.push(template.id);
          track(template.id, "open");
          document.title = `${titleOf(template)} · עורך · מחולל הממים של הפלאפל`;
        } else document.title = "עורך · מחולל הממים של הפלאפל";
      } catch (e) {
        console.error(e);
        if (live) setStatus("error");
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mc, catalog, catalogError]);

  // Keyboard shortcuts and paste.
  useEffect(() => {
    if (!mc) return;
    const typing = (el: EventTarget | null) => !!(el as HTMLElement)?.closest?.("input, textarea, [contenteditable]") && !(el as HTMLElement).closest(".canvas-container");
    const onKey = (e: KeyboardEvent) => {
      const editing = (mc.active() as TextObj | undefined)?.isEditing;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z" && !typing(e.target) && !editing) {
        e.preventDefault();
        if (e.shiftKey) mc.redo();
        else mc.undo();
      } else if (mod && e.key.toLowerCase() === "y" && !typing(e.target) && !editing) {
        e.preventDefault();
        mc.redo();
      } else if ((e.key === "Delete" || e.key === "Backspace") && !typing(e.target) && !editing && mc.active()) {
        e.preventDefault();
        mc.remove();
      } else if (e.key.startsWith("Arrow") && !typing(e.target) && !editing && mc.active()) {
        const step = e.shiftKey ? 10 : 1;
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (d && mc.nudge(d[0] / mc.zoom, d[1] / mc.zoom)) e.preventDefault();
      } else if (e.key === "Escape" && mc.active() && !editing) {
        mc.fc.discardActiveObject();
        mc.fc.requestRenderAll();
        rerender();
      }
    };
    const onPaste = async (e: ClipboardEvent) => {
      if (typing(e.target) || (mc.active() as TextObj | undefined)?.isEditing) return;
      const b = blobFromPaste(e);
      if (b) {
        e.preventDefault();
        await replaceBackground(b);
      }
    };
    window.addEventListener("keydown", onKey);
    document.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("paste", onPaste);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mc]);

  // Open the text panel when a text box is picked on the canvas.
  const active = mc?.active();
  useEffect(() => {
    if (active?.role === "text") setTab("text");
    else if (active?.role === "sticker") setTab("stickers");
  }, [active]);

  async function replaceBackground(b: Blob) {
    if (!mc) return;
    setBgSheet(false);
    try {
      await mc.setBackground(await prepareBackground(b), false);
      mc.commit();
      toast("התמונה הוחלפה");
    } catch {
      toast("לא הצלחנו לטעון את התמונה", "error");
    }
  }

  async function addText() {
    if (!mc) return;
    const f = defaultFont.current;
    const last = mc.texts().find((t) => t === mc.active()) ?? mc.texts()[0];
    const t = mc.addText(
      last
        ? { fontFamily: last.fontFamily, fontWeight: Number(last.fontWeight), fontLabel: last.fontLabel, fill: String(last.fill), stroke: String(last.stroke), strokeWidth: last.strokeWidth, shadow: last.shadowOn }
        : { fontFamily: f.family, fontWeight: 700, fontLabel: f.label },
      "center",
    );
    setTab("text");
    setMobileOpen(true);
    // Focus the new line's field so typing starts right away.
    requestAnimationFrame(() => {
      const fields = document.querySelectorAll<HTMLTextAreaElement>("[data-panel] textarea");
      const sorted = mc.texts().sort((a, b) => a.top - b.top);
      fields[sorted.indexOf(t)]?.focus();
    });
  }

  async function pickFont(f: FontChoice) {
    const t = mc?.active() as TextObj | undefined;
    if (!mc || !t) return;
    const w = nearestWeight(f.weights, Number(t.fontWeight) || 700);
    if (!(await loadFont(f, w))) return toast("לא הצלחנו לטעון את הגופן", "error");
    mc.updateText(t, { fontFamily: f.family, fontWeight: w, fontLabel: f.label });
  }

  async function setWeight(t: TextObj, w: number) {
    const f = fontOf(t.fontFamily);
    if (f && !(await loadFont(f, w))) return toast("לא הצלחנו לטעון את העובי הזה", "error");
    mc?.updateText(t, { fontWeight: w });
  }

  // ----- export -----

  const fileName = `${template?.slug ?? "meme"}.jpg`;
  const downloadBlob = (b: Blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };

  async function download() {
    if (!mc) return;
    setBusy("download");
    try {
      downloadBlob(await mc.toBlob());
      track(template?.id, "download");
      toast("המם נשמר");
    } catch {
      toast("השמירה נכשלה", "error");
    } finally {
      setBusy("");
    }
  }

  // Share = save the meme and get a short link (g.hafalafel.com/m/<code>).
  async function makeLink() {
    if (!mc) return;
    const at = mc.stateKey();
    if (linkFor.current?.key === at) return setLink({ status: "ready", url: linkFor.current.url });
    setLink({ status: "creating" });
    try {
      const blob = await mc.toBlob(); // also ends text editing, so read the state after it
      const key = mc.stateKey();
      const { url } = await createShareLink(blob, template?.id);
      linkFor.current = { key, url };
      setLink({ status: "ready", url });
      track(template?.id, "share");
    } catch (e) {
      setLink({ status: "error", message: e instanceof ShareError ? e.message : "לא הצלחנו ליצור קישור, נסו שוב" });
    }
  }

  function share() {
    setShareOpen(true);
    void makeLink();
  }

  // The old way: send the image file itself (or download it where the browser can't share files).
  async function shareImage() {
    if (!mc) return;
    setBusy("share");
    try {
      const blob = await mc.toBlob();
      const file = new File([blob], fileName, { type: "image/jpeg" });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          track(template?.id, "share");
        } catch (e) {
          if ((e as DOMException).name !== "AbortError") throw e;
        }
      } else {
        downloadBlob(blob);
        track(template?.id, "download");
        toast("הדפדפן לא תומך בשיתוף ישיר, אז המם הורד");
      }
    } catch {
      toast("השיתוף נכשל", "error");
    } finally {
      setBusy("");
    }
  }

  async function copy() {
    if (!mc) return;
    if (!window.ClipboardItem || !navigator.clipboard?.write) return toast("הדפדפן לא תומך בהעתקת תמונה", "error");
    setBusy("copy");
    try {
      // Safari needs the ClipboardItem created right away, with the image as a promise.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": mc.toBlob("image/png") })]);
      track(template?.id, "share");
      toast("המם הועתק");
    } catch {
      toast("ההעתקה נכשלה", "error");
    } finally {
      setBusy("");
    }
  }

  // ----- render -----

  const ready = status === "ready" && mc;
  const panel = ready && (
    <div data-panel className="flex flex-col gap-4">
      {tab === "text" && <TextPanel mc={mc} fontOf={fontOf} onAdd={addText} onPickFont={() => setFontOpen(true)} onFontWeight={setWeight} />}
      {tab === "stickers" && (
        <StickerPanel
          mc={mc}
          onOwn={() => setStickerSheet(true)}
          onAdd={(url) => mc.addSticker(url).catch(() => toast("לא הצלחנו לטעון את המדבקה", "error"))}
        />
      )}
      {tab === "layout" && <LayoutPanel mc={mc} />}
      {tab === "background" && (
        <BackgroundPanel
          onReplace={() => setBgSheet(true)}
          canReset={!!template}
          onReset={async () => {
            if (!catalog || !template) return;
            await mc.setBackground(fullUrl(catalog, template));
            mc.commit();
          }}
        />
      )}
    </div>
  );

  const actions = (
    <>
      <IconButton label="העתקה" icon={busy === "copy" ? <Loader2 className="animate-spin" /> : <Copy />} onClick={copy} disabled={!ready || !!busy} />
      <IconButton label="הורדה" icon={busy === "download" ? <Loader2 className="animate-spin" /> : <Download />} onClick={download} disabled={!ready || !!busy} className="lg:hidden" />
      <Button icon={<Share2 />} onClick={share} disabled={!ready || !!busy} className="max-lg:hidden">
        שיתוף
      </Button>
      <Button variant="primary" icon={<Download />} onClick={download} disabled={!ready || !!busy} className="max-lg:hidden">
        הורדה
      </Button>
      <Button variant="primary" icon={<Share2 />} onClick={share} disabled={!ready || !!busy} className="lg:hidden">
        שיתוף
      </Button>
    </>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg">
      <header className="z-20 flex h-14 shrink-0 items-center gap-1 border-b border-border bg-surface px-2 lg:h-16 lg:px-4">
        <IconButton label="חזרה לתבניות" icon={<ArrowRight />} onClick={() => (history.length > 1 ? history.back() : navigate("/"))} />
        {/* Phones have no room for the name, so they get an info icon to the template page instead. */}
        {template && (
          <a
            href={`/t/${encodeURIComponent(template.slug)}`}
            onClick={linkClick}
            aria-label={`מידע על התבנית ${titleOf(template)}`}
            title="מידע על התבנית"
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-fg hover:bg-surface-2 active:bg-surface-3 sm:hidden [&>svg]:size-5"
          >
            <Info aria-hidden />
          </a>
        )}
        <div className="min-w-0 flex-1 px-1 max-sm:invisible">
          {template ? (
            <a href={`/t/${encodeURIComponent(template.slug)}`} onClick={linkClick} className="block truncate font-semibold hover:underline">
              {titleOf(template)}
            </a>
          ) : (
            <span className="block truncate font-semibold">{slug ? "" : "תמונה משלכם"}</span>
          )}
        </div>
        <IconButton label="ביטול (Ctrl+Z)" icon={<Undo2 />} onClick={() => mc?.undo()} disabled={!mc?.canUndo()} />
        <IconButton label="חזרה (Ctrl+Shift+Z)" icon={<Redo2 />} onClick={() => mc?.redo()} disabled={!mc?.canRedo()} />
        <div className="mx-1 h-6 w-px bg-border max-sm:hidden" />
        <div className="flex items-center gap-1 lg:gap-2">{actions}</div>
        <div className="ms-2 max-lg:hidden">
          <ThemeSwitch />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Tool panel: start side on desktop, under the canvas on phones and tablets. */}
        <aside
          className={cx(
            "order-2 flex min-h-0 flex-col border-border bg-surface lg:order-none lg:w-[380px] lg:shrink-0 lg:border-e",
            mobileOpen ? "max-lg:max-h-[44dvh] max-lg:border-t" : "max-lg:hidden",
          )}
        >
          <div role="tablist" aria-label="כלים" className="flex gap-1 border-b border-border p-2 max-lg:hidden">
            {TABS.map(([k, label, icon]) => (
              <button
                key={k}
                role="tab"
                type="button"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cx(
                  "flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors [&>svg]:size-[18px]",
                  tab === k ? "bg-accent-soft text-accent-text" : "text-fg-muted hover:bg-surface-2 hover:text-fg",
                )}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            <div className="mb-4 lg:hidden">
              <PanelTitle>{TABS.find((t) => t[0] === tab)![1]}</PanelTitle>
            </div>
            {panel || <div className="h-40 animate-pulse rounded-lg bg-surface-2" />}
          </div>
        </aside>

        {/* Canvas */}
        <main className="relative flex min-h-0 flex-1 bg-canvas p-3 sm:p-5">
          <div ref={stage} className="grid min-h-0 min-w-0 flex-1 place-items-center">
            <div className={cx("overflow-hidden rounded-sm", status !== "ready" && "invisible")} dir="ltr">
              <canvas ref={canvasEl} aria-label="המם" />
            </div>
          </div>
          {status === "loading" && (
            <div className="absolute inset-0 grid place-items-center text-fg-muted" role="status">
              <Loader2 className="size-8 animate-spin" aria-label="טוען" />
            </div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <p className="text-fg-muted">לא הצלחנו לפתוח את התבנית.</p>
              <Button variant="primary" onClick={() => navigate("/")}>
                לכל התבניות
              </Button>
            </div>
          )}
        </main>
      </div>

      {/* Bottom tab bar on phones and tablets. */}
      <nav role="tablist" aria-label="כלים" className="z-10 flex shrink-0 border-t border-border bg-surface safe-bottom pt-1 lg:hidden">
        {TABS.map(([k, label, icon]) => {
          const on = tab === k && mobileOpen;
          return (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => (tab === k ? setMobileOpen((o) => !o) : (setTab(k), setMobileOpen(true)))}
              className={cx(
                "flex min-h-12 flex-1 cursor-pointer flex-col items-center justify-center gap-0.5 text-xs font-medium [&>svg]:size-5",
                on ? "text-accent-text" : "text-fg-muted",
              )}
            >
              {icon}
              {label}
            </button>
          );
        })}
      </nav>

      <FontPicker
        open={fontOpen}
        onClose={() => setFontOpen(false)}
        pinned={pinned}
        value={(mc?.active() as TextObj | undefined)?.fontFamily ?? ""}
        onPick={pickFont}
      />
      <ShareSheet
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        link={link}
        onRetry={makeLink}
        onShareImage={shareImage}
        busyImage={busy === "share"}
      />
      <ImageSourceSheet open={bgSheet} onClose={() => setBgSheet(false)} onImage={replaceBackground} title="החלפת התמונה" />
      <ImageSourceSheet
        open={stickerSheet}
        onClose={() => setStickerSheet(false)}
        onImage={(b) => (setStickerSheet(false), setStickerBlob(b))}
        title="מדבקה משלכם"
      />
      <BgRemoveSheet
        allowSuggest
        blob={stickerBlob}
        onClose={() => setStickerBlob(null)}
        onDone={(url) => {
          setStickerBlob(null);
          mc?.addSticker(url, false);
          setTab("stickers");
        }}
      />
    </div>
  );
}
