import { prisma } from "./prisma";
import { wibParts, ymdWIB, toNum } from "./format";
import type { BusinessSetting } from "@prisma/client";

export type BankAccount = { bankName: string; accountNumber: string; accountHolder: string };
export type QrisInfo = { enabled: boolean; merchantName: string; imageUrl: string; notes: string };
export type SocialMedia = { instagram?: string; facebook?: string; tiktok?: string };
export type PublicZone = {
  id: string; name: string; kecamatan: string; villages: string[];
  fee: number; minOrder: number; freeDeliveryMin: number | null;
};

export async function getSettings(): Promise<BusinessSetting> {
  const existing = await prisma.businessSetting.findUnique({ where: { id: "default" } });
  if (existing) return existing;
  return prisma.businessSetting.create({ data: { id: "default" } });
}

export function parseJsonArray<T>(value: unknown, fallback: T[] = []): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : fallback;
    } catch { return fallback; }
  }
  return fallback;
}

export function parseBankAccounts(value: unknown): BankAccount[] {
  return parseJsonArray<Partial<BankAccount>>(value).map((a) => ({
    bankName: String(a.bankName || ""), accountNumber: String(a.accountNumber || ""), accountHolder: String(a.accountHolder || ""),
  })).filter((a) => a.bankName || a.accountNumber);
}

export function parseQrisInfo(value: unknown): QrisInfo {
  const v = (value && typeof value === "object" ? value : {}) as Partial<QrisInfo>;
  return { enabled: Boolean(v.enabled), merchantName: String(v.merchantName || ""), imageUrl: String(v.imageUrl || ""), notes: String(v.notes || "") };
}

export function parseSocialMedia(value: unknown): SocialMedia {
  const v = (value && typeof value === "object" ? value : {}) as SocialMedia;
  return { instagram: v.instagram || "", facebook: v.facebook || "", tiktok: v.tiktok || "" };
}

export function isOpenNow(settings: Pick<BusinessSetting, "operatingDays" | "hoursOpen" | "hoursClose" | "holidays"> & { storeStatusMode?: string | null }, now: Date = new Date()): boolean {
  if (settings.storeStatusMode === "OPEN") return true;
  if (settings.storeStatusMode === "CLOSED") return false;
  const days = parseJsonArray<number>(settings.operatingDays, [0, 1, 2, 3, 4, 5, 6]);
  const holidays = parseJsonArray<string>(settings.holidays, []);
  const p = wibParts(now);
  if (holidays.includes(ymdWIB(now))) return false;
  if (!days.includes(p.dow)) return false;
  const [oh, om] = settings.hoursOpen.split(":").map((x) => Number(x) || 0);
  const [ch, cm] = settings.hoursClose.split(":").map((x) => Number(x) || 0);
  const nowMin = p.hh * 60 + p.mm;
  const open = oh * 60 + om;
  const close = ch * 60 + cm;
  if (open === close) return true; // 24 jam
  if (close > open) return nowMin >= open && nowMin < close;
  return nowMin >= open || nowMin < close; // lewat tengah malam
}

export async function getPublicSettings() {
  const s = await getSettings();
  const zones = await prisma.deliveryZone.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  const pubZones: PublicZone[] = zones.map((z) => ({
    id: z.id, name: z.name, kecamatan: z.kecamatan,
    villages: parseJsonArray<string>(z.villages, []),
    fee: toNum(z.fee), minOrder: toNum(z.minOrder),
    freeDeliveryMin: z.freeDeliveryMin === null ? null : toNum(z.freeDeliveryMin),
  }));
  return {
    businessName: s.businessName,
    tagline: s.tagline,
    logoUrl: s.logoUrl,
    bannerUrl: s.bannerUrl,
    address: s.address,
    whatsappNumber: s.whatsappNumber,
    contactEmail: s.contactEmail,
    contactPhone: s.contactPhone,
    hoursOpen: s.hoursOpen,
    hoursClose: s.hoursClose,
    storeStatusMode: ((s as { storeStatusMode?: string }).storeStatusMode || "AUTO") as "AUTO" | "OPEN" | "CLOSED",
    operatingDays: parseJsonArray<number>(s.operatingDays, [0, 1, 2, 3, 4, 5, 6]),
    holidays: parseJsonArray<string>(s.holidays, []),
    minOrder: toNum(s.minOrder),
    cancellationPolicy: s.cancellationPolicy,
    bankAccounts: parseBankAccounts(s.bankAccounts),
    qrisInfo: parseQrisInfo(s.qrisInfo),
    socialMedia: parseSocialMedia(s.socialMedia),
    isOpenNow: isOpenNow(s),
    zones: pubZones,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3200",
  };
}

export type PublicSettings = Awaited<ReturnType<typeof getPublicSettings>>;
