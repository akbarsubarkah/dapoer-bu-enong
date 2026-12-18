export type ApiResult<T = unknown> = { data: T; meta: Record<string, unknown> | null; status: number };

export async function apiRequest<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<ApiResult<T>> {
  const headers: Record<string, string> = { ...((init?.headers as Record<string, string>) || {}) };
  let body = init?.body;
  if (init?.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(init.json);
  }
  const res = await fetch(url, { ...init, headers, body, credentials: "same-origin" });
  const text = await res.text();
  let json: { success?: boolean; data?: T; meta?: Record<string, unknown>; error?: { message?: string; code?: string; details?: unknown } } | null = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* bukan JSON */ }
  if (!res.ok || (json && json.success === false)) {
    const err = new Error(json?.error?.message || `Permintaan gagal (HTTP ${res.status})`) as Error & { status?: number; code?: string; details?: unknown };
    err.status = res.status;
    err.code = json?.error?.code;
    err.details = json?.error?.details;
    throw err;
  }
  return { data: (json?.data ?? json) as T, meta: json?.meta ?? null, status: res.status };
}

export async function apiFetch<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  return (await apiRequest<T>(url, init)).data;
}

export async function uploadFile(file: File, prefix = "upload"): Promise<{ url: string; key: string; size: number; mime: string }> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("prefix", prefix);
  const res = await fetch("/api/v1/uploads", { method: "POST", body: fd, credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error?.message || "Gagal mengunggah gambar");
  return json.data;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Terjadi kesalahan. Silakan coba lagi.";
}

export function newIdempotencyKey(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  } catch { /* ignore */ }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function formatApiDate(iso?: string | null): string {
  if (!iso) return "-";
  return new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function ymdTodayWIB(): string {
  const t = new Date(Date.now() + 7 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

export function addDaysYmd(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00+07:00`);
  const n = new Date(d.getTime() + days * 86400000);
  const t = new Date(n.getTime() + 7 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

export function monthStartYmd(): string {
  const t = new Date(Date.now() + 7 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-01`;
}
