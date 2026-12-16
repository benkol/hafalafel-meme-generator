import { useEffect, useState } from "react";
import { Check, CircleCheck, ImagePlus, Send, X } from "lucide-react";
import { AppHeader } from "../components/AppHeader";
import { ImageSourceSheet } from "../components/ImageSourceSheet";
import { Turnstile } from "../components/Turnstile";
import { Button } from "../ui/Button";
import { Switch } from "../ui/Switch";
import { TextField } from "../ui/TextField";
import { prepareTemplate } from "../lib/imageproc";
import { navigate } from "../lib/router";

type Prepared = Awaited<ReturnType<typeof prepareTemplate>>;

const DO = ["תמונה נקייה, בלי טקסט עליה", "תמונה חדה וברורה", "שם בעברית שאנשים יחפשו", "קישור למקור המם, אם יש"];
const DONT = ["מם שכבר יש באתר", "תמונות של אנשים פרטיים בלי הסכמה", "תוכן פוגעני, גזעני או מיני", "תמונות עם סימן מים"];

/** "Suggest a template": a short form that goes to the moderation queue. */
export default function SubmitTemplate() {
  const [img, setImg] = useState<Prepared | null>(null);
  const [pick, setPick] = useState(false);
  const [f, setF] = useState({ titleHe: "", titleEn: "", desc: "", info: "", il: true, name: "", email: "", note: "" });
  const [token, setToken] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  useEffect(() => {
    document.title = "הצעת תבנית · מחולל הממים של הפלאפל";
  }, []);

  const onImage = async (b: Blob) => {
    setPick(false);
    setError("");
    try {
      setImg(await prepareTemplate(b));
    } catch {
      setError("לא הצלחנו לקרוא את התמונה");
    }
  };

  const send = async () => {
    if (!img) return setError("בחרו תמונה");
    if (!f.titleHe.trim() && !f.titleEn.trim()) return setError("כתבו שם לתבנית");
    if (!token) return setError("השלימו את בדיקת האבטחה");
    setState("sending");
    setError("");
    const body = new FormData();
    body.append("full", img.full, "full.webp");
    body.append("thumb", img.thumb, "thumb.webp");
    body.append("w", String(img.w));
    body.append("h", String(img.h));
    body.append("phash", img.phash);
    body.append("titleHe", f.titleHe);
    body.append("titleEn", f.titleEn);
    body.append("desc", f.desc);
    body.append("info", f.info);
    body.append("origin", f.il ? "il" : "intl");
    body.append("name", f.name);
    body.append("email", f.email);
    body.append("note", f.note);
    body.append("token", token);
    try {
      const r = await fetch("/api/submit/template", { method: "POST", body });
      if (r.ok) return setState("sent");
      const { error: code } = (await r.json().catch(() => ({}))) as { error?: string };
      setError(
        code === "rate_limited" ? "שלחתם הרבה הצעות היום. נסו שוב מחר." : code === "captcha" ? "בדיקת האבטחה נכשלה. נסו שוב." : "השליחה נכשלה. נסו שוב.",
      );
    } catch {
      setError("השליחה נכשלה. בדקו את החיבור ונסו שוב.");
    }
    setState("idle");
  };

  if (state === "sent")
    return (
      <div className="min-h-dvh bg-bg">
        <AppHeader />
        <main className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-20 text-center">
          <CircleCheck className="size-12 text-success" aria-hidden />
          <h1 className="text-2xl font-bold">תודה! ההצעה נשלחה</h1>
          <p className="text-fg-muted">נבדוק אותה בקרוב. אם היא תאושר, היא תופיע בגלריה.</p>
          <div className="flex gap-2">
            <Button variant="primary" onClick={() => navigate("/")}>
              לכל התבניות
            </Button>
            <Button onClick={() => (setImg(null), setF((x) => ({ ...x, titleHe: "", titleEn: "", desc: "", info: "", note: "" })), setState("idle"))}>
              הצעה נוספת
            </Button>
          </div>
        </main>
      </div>
    );

  return (
    <div className="min-h-dvh bg-bg">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-4 py-6 pb-16">
        <h1 className="text-2xl font-bold">הצעת תבנית לגלריה</h1>
        <p className="mt-1 text-fg-muted">כל הצעה נבדקת לפני שהיא מתפרסמת.</p>

        <section className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="כללים">
          <div className="rounded-lg border border-border bg-surface p-4">
            <h2 className="mb-2 font-semibold">כן</h2>
            <ul className="flex flex-col gap-1.5 text-sm">
              {DO.map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border border-border bg-surface p-4">
            <h2 className="mb-2 font-semibold">לא</h2>
            <ul className="flex flex-col gap-1.5 text-sm">
              {DONT.map((t) => (
                <li key={t} className="flex gap-2">
                  <X className="mt-0.5 size-4 shrink-0 text-danger-text" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <form
          className="mt-6 flex flex-col gap-5 rounded-lg border border-border bg-surface p-4 sm:p-6"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-fg-muted">1. התמונה</span>
            {img ? (
              <div className="flex items-center gap-3">
                <img src={img.preview} alt="התמונה שנבחרה" className="h-28 w-auto rounded-md border border-border object-contain" />
                <Button onClick={() => setPick(true)}>החלפה</Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setPick(true)}
                className="flex h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong text-fg-muted hover:border-accent hover:text-fg"
              >
                <ImagePlus className="size-7" aria-hidden />
                בחירת תמונה
              </button>
            )}
          </div>

          <span className="text-sm font-medium text-fg-muted">2. פרטים</span>
          <TextField label="שם בעברית" value={f.titleHe} onChange={set("titleHe")} placeholder="למשל: ילד הצלחה" maxLength={120} />
          <TextField label="שם באנגלית (לא חובה)" dir="ltr" value={f.titleEn} onChange={set("titleEn")} placeholder="Success Kid" maxLength={120} />
          <TextField label="תיאור קצר (לא חובה)" value={f.desc} onChange={set("desc")} maxLength={400} />
          <TextField label="קישור למקור (לא חובה)" type="url" dir="ltr" inputMode="url" value={f.info} onChange={set("info")} placeholder="https://knowyourmeme.com/..." />
          <Switch label="מם ישראלי" checked={f.il} onChange={(v) => setF((x) => ({ ...x, il: v }))} />

          <span className="text-sm font-medium text-fg-muted">3. עליכם (לא חובה)</span>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="שם" value={f.name} onChange={set("name")} maxLength={80} autoComplete="name" />
            <TextField label="אימייל" type="email" dir="ltr" value={f.email} onChange={set("email")} maxLength={160} autoComplete="email" hint="רק אם תרצו שנחזור אליכם" />
          </div>
          <TextField label="הערה לצוות" value={f.note} onChange={set("note")} maxLength={500} />

          <Turnstile onToken={setToken} />
          {error && (
            <p role="alert" className="text-sm text-danger-text">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" size="lg" icon={<Send />} disabled={state === "sending"}>
            {state === "sending" ? "שולח..." : "שליחה לבדיקה"}
          </Button>
        </form>
      </main>
      <ImageSourceSheet open={pick} onClose={() => setPick(false)} onImage={onImage} title="תמונה לתבנית" />
    </div>
  );
}
