// Admin API client. Cloudflare Access handles sign-in; requests carry its cookie automatically.

export class ApiError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

export async function api<T = { ok: true }>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const r = await fetch(`/api/admin${path}`, {
    credentials: "same-origin",
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), headers: { "Content-Type": "application/json" } } : {}),
  });
  // Access answers an expired session with a redirect to its login page.
  if (r.redirected || r.type === "opaqueredirect") throw new ApiError(401, "unauthorized");
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (body as { error?: string }).error ?? "error");
  return body as T;
}

export const ERRORS: Record<string, string> = {
  unauthorized: "צריך להתחבר מחדש. רעננו את הדף.",
  missing_fields: "חסרים פרטים",
  not_a_font: "הקובץ אינו קובץ גופן",
  family_is_google: "יש כבר גופן של Google בשם הזה",
  not_found: "לא נמצא",
};
export const errorText = (e: unknown) => (e instanceof ApiError ? ERRORS[e.code] ?? `שגיאה (${e.status})` : "משהו השתבש");

export type AdminTemplate = {
  id: number; slug: string; he: string | null; en: string | null; origin: "il" | "intl"; status: "published" | "hidden" | "pending";
  featured: number; key: string; w: number; h: number; hasDesc: number; created: number; opens: number; downloads: number; lastUsed: number | null;
};

export const thumbKey = (key: string) => key.replace(/full(-\w+)?\.webp$/, "thumb$1.webp");
/** Pending images are private and come through the admin API; published ones from the media domain. */
export const imageUrl = (mediaBase: string, key: string) =>
  key.startsWith("pending/") ? `/api/admin/image?key=${encodeURIComponent(key)}` : `${mediaBase.replace(/\/$/, "")}/${key}`;

export const date = (sec: number | null | undefined) => (sec ? new Date(sec * 1000).toLocaleDateString("he-IL") : "—");
