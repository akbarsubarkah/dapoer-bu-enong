import type { Prisma } from "@prisma/client";

export type MoneyLike = Prisma.Decimal | number | string | null | undefined;

export const WIB_MS = 7 * 3600 * 1000;
export const DAY_MS = 86400 * 1000;

export function toNum(v: MoneyLike): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const n = Number(v.toString());
  return Number.isFinite(n) ? n : 0;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function formatRupiah(v: MoneyLike): string {
  return "Rp " + new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(toNum(v)));
}

export function formatNumber(v: MoneyLike, digits = 0): string {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: digits }).format(toNum(v));
}

export function formatCompact(v: MoneyLike): string {
  const n = toNum(v);
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return (n / 1_000_000_000).toFixed(1).replace(".", ",") + " M";
  if (abs >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(".", ",") + " jt";
  if (abs >= 1_000) return Math.round(n / 1_000) + " rb";
  return String(Math.round(n));
}

// ── Waktu Indonesia Barat (UTC+7, tanpa DST) ──────────────────────
export type WibParts = { y: number; m: number; d: number; hh: number; mm: number; ss: number; dow: number };

export function wibParts(date: Date = new Date()): WibParts {
  const t = new Date(date.getTime() + WIB_MS);
  return {
    y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(),
    hh: t.getUTCHours(), mm: t.getUTCMinutes(), ss: t.getUTCSeconds(), dow: t.getUTCDay(),
  };
}

export function pad2(n: number): string {
  return n < 10 ? "0" + n : String(n);
}

export function ymdWIB(date: Date = new Date()): string {
  const p = wibParts(date);
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}`;
}

export function ymdCompactWIB(date: Date = new Date()): string {
  return ymdWIB(date).replace(/-/g, "");
}

export function wibStartOfDay(input: string | Date): Date {
  const ymd = typeof input === "string" ? input : ymdWIB(input);
  return new Date(`${ymd}T00:00:00+07:00`);
}

export function wibEndOfDay(input: string | Date): Date {
  return new Date(wibStartOfDay(input).getTime() + DAY_MS);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

export function addMonths(date: Date, months: number): Date {
  const p = wibParts(date);
  // bulan ke-0-based; Date.UTC menormalkan overflow
  return new Date(Date.UTC(p.y, p.m - 1 + months, p.d, p.hh, p.mm, p.ss) - WIB_MS);
}

export function todayRangeWIB(now: Date = new Date()): { from: Date; to: Date; ymd: string } {
  const ymd = ymdWIB(now);
  const from = wibStartOfDay(ymd);
  return { from, to: addDays(from, 1), ymd };
}

export function monthRangeWIB(now: Date = new Date()): { from: Date; to: Date; ymd: string } {
  const p = wibParts(now);
  const from = new Date(Date.UTC(p.y, p.m - 1, 1) - WIB_MS);
  const to = new Date(Date.UTC(p.y, p.m, 1) - WIB_MS);
  return { from, to, ymd: `${p.y}-${pad2(p.m)}` };
}

export function isValidYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(s + "T00:00:00+07:00").getTime());
}

export function parseRange(
  searchParams: { get(name: string): string | null } | URLSearchParams | null | undefined,
  defaultDays = 30,
  now: Date = new Date()
): { from: Date; to: Date; fromYmd: string; toYmd: string } {
  const get = (k: string) => {
    if (!searchParams) return null;
    return typeof (searchParams as URLSearchParams).get === "function" ? searchParams.get(k) : null;
  };
  const toRaw = get("to");
  const fromRaw = get("from");
  const toYmd = isValidYmd(toRaw) ? toRaw : ymdWIB(now);
  const to = wibEndOfDay(toYmd);
  const defaultFrom = addDays(wibStartOfDay(toYmd), -(defaultDays - 1));
  const from = isValidYmd(fromRaw) ? wibStartOfDay(fromRaw) : defaultFrom;
  const fromYmd = isValidYmd(fromRaw) ? fromRaw : ymdWIB(from);
  return { from: from.getTime() > to.getTime() ? wibStartOfDay(toYmd) : from, to, fromYmd: from.getTime() > to.getTime() ? toYmd : fromYmd, toYmd };
}

const ID_DATE = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric" });
const ID_DATE_LONG = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const ID_DATETIME = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ID_TIME = new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });

export function formatDateWIB(d: Date | string | null | undefined, long = false): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return long ? ID_DATE_LONG.format(date) : ID_DATE.format(date);
}
export function formatDateTimeWIB(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return ID_DATETIME.format(date);
}
export function formatTimeWIB(d: Date | string | null | undefined): string {
  if (!d) return "-";
  const date = typeof d === "string" ? new Date(d) : d;
  return ID_TIME.format(date);
}
export function formatDayShort(d: Date): string {
  const p = wibParts(d);
  return `${pad2(p.d)}/${pad2(p.m)}`;
}
export function formatMonthShort(d: Date): string {
  const bulan = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const p = wibParts(d);
  return `${bulan[p.m - 1]} ${String(p.y).slice(2)}`;
}
export function formatDateInputWIB(d: Date | string | null | undefined): string {
  if (!d) return "";
  return ymdWIB(typeof d === "string" ? new Date(d) : d);
}
export function formatDateTimeLocalWIB(d: Date | string | null | undefined): string {
  if (!d) return "";
  const p = wibParts(typeof d === "string" ? new Date(d) : d);
  return `${p.y}-${pad2(p.m)}-${pad2(p.d)}T${pad2(p.hh)}:${pad2(p.mm)}`;
}

export function normalizePhone(phone: string): string {
  let digits = String(phone || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

export function waLink(phone: string, text = ""): string {
  const p = normalizePhone(phone);
  const q = text ? `?text=${encodeURIComponent(text)}` : "";
  return `https://wa.me/${p}${q}`;
}

export function slugify(text: string): string {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "item";
}

export function startOfWeekWIB(date: Date): Date {
  const p = wibParts(date);
  const mondayOffset = (p.dow + 6) % 7; // Senin = 0
  const startOfDay = wibStartOfDay(date);
  return addDays(startOfDay, -mondayOffset);
}

export function isDateInRange(d: Date | null | undefined, from: Date, to: Date): boolean {
  if (!d) return false;
  const t = d.getTime();
  return t >= from.getTime() && t < to.getTime();
}

export function minutesSince(d: Date | string): number {
  const date = typeof d === "string" ? new Date(d) : d;
  return Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
}
