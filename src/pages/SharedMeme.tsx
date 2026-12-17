import { useEffect, useState } from "react";
import { Check, Download, Link2, Share2, Wand2 } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { Button } from "../ui/Button";
import { useToast } from "../ui/Toast";
import { copyText, loadSharedMeme, type SharedMeme } from "../lib/share";
import { linkClick, navigate } from "../lib/router";

/** /m/<code>: a meme someone shared, with a way to make your own. */
export default function SharedMemePage({ code }: { code: string }) {
  const toast = useToast();
  const [state, setState] = useState<{ meme?: SharedMeme | null; error?: boolean }>({});
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    loadSharedMeme(code)
      .then((meme) => live && setState({ meme }))
      .catch(() => live && setState({ error: true }));
    return () => {
      live = false;
    };
  }, [code]);

  const m = state.meme;
  const name = m?.template ? m.template.he || m.template.en : null;
  useEffect(() => {
    document.title = "מם מהמחולל של הפלאפל · מחולל הממים של הפלאפל";
  }, []);

  if (state.error || state.meme === null)
    return (
      <div className="min-h-dvh bg-bg">
        <AppHeader />
        <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-20 text-center">
          <h1 className="text-xl font-semibold">{state.error ? "לא הצלחנו לטעון את המם" : "המם הזה לא נמצא"}</h1>
          <Button variant="primary" onClick={() => navigate("/")}>
            צרו מם משלכם
          </Button>
        </main>
      </div>
    );

  const pageUrl = `${location.origin}/m/${code}`;

  async function share() {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ url: pageUrl });
      } catch {
        /* cancelled */
      }
      return;
    }
    if (await copyText(pageUrl)) {
      setCopied(true);
      toast("הקישור הועתק");
    }
  }

  async function download() {
    if (!m) return;
    try {
      const blob = await fetch(m.image).then((r) => (r.ok ? r.blob() : Promise.reject()));
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `meme-${code}.${blob.type === "image/png" ? "png" : "jpg"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch {
      window.open(m.image, "_blank", "noopener");
    }
  }

  return (
    <div className="min-h-dvh bg-bg">
      <AppHeader />
      <main className="mx-auto max-w-5xl px-4 py-6">
        {!m ? (
          <div className="aspect-video animate-pulse rounded-lg bg-surface-2" />
        ) : (
          <div className="grid gap-6 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start">
            <div className="grid place-items-center overflow-hidden rounded-lg border border-border bg-canvas">
              <img
                src={m.image}
                alt={name ? `מם מהתבנית ${name}` : "מם"}
                width={m.w}
                height={m.h}
                className="max-h-[75dvh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="text-2xl font-bold">מם מהמחולל של הפלאפל</h1>
                {name && m.template && (
                  <p className="mt-1 text-fg-muted">
                    מהתבנית{" "}
                    <a href={`/t/${encodeURIComponent(m.template.slug)}`} onClick={linkClick} className="text-accent-text hover:underline">
                      {name}
                    </a>
                  </p>
                )}
              </div>
              <Button
                variant="primary"
                size="lg"
                icon={<Wand2 />}
                onClick={() => navigate(m.template ? `/edit/${encodeURIComponent(m.template.slug)}` : "/")}
              >
                {m.template ? "צרו מם משלכם מהתבנית הזו" : "צרו מם משלכם"}
              </Button>
              <div className="flex flex-wrap gap-2">
                <Button icon={copied ? <Check /> : typeof navigator.share === "function" ? <Share2 /> : <Link2 />} onClick={share}>
                  {typeof navigator.share === "function" ? "שיתוף" : copied ? "הועתק" : "העתקת הקישור"}
                </Button>
                <Button icon={<Download />} onClick={download}>
                  הורדה
                </Button>
              </div>
              {m.template && (
                <a href="/" onClick={linkClick} className="inline-flex min-h-11 items-center self-start text-accent-text hover:underline">
                  לכל התבניות
                </a>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
