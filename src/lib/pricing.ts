import { round2, toNum, type MoneyLike } from "./format";

export class PricingError extends Error {
  status = 422;
  code = "PRICING_ERROR";
}

export function effectiveUnitPrice(p: { priceSell: MoneyLike; pricePromo?: MoneyLike | null }, variantDelta: MoneyLike = 0): number {
  const sell = toNum(p.priceSell);
  const promo = toNum(p.pricePromo);
  const base = promo > 0 && promo < sell ? promo : sell;
  return round2(Math.max(0, base + toNum(variantDelta)));
}

export type VoucherLike = {
  code: string;
  discountType: "PERCENTAGE" | "FIXED";
  discountValue: MoneyLike;
  minPurchase: MoneyLike;
  maxDiscount?: MoneyLike | null;
  quota?: number | null;
  usedCount: number;
  startsAt?: Date | null;
  expiresAt?: Date | null;
  isActive: boolean;
};

export function validateVoucher(voucher: VoucherLike | null | undefined, subtotal: number, now: Date = new Date()): { voucher: VoucherLike; discount: number } {
  if (!voucher) throw new PricingError("Kode voucher tidak ditemukan.");
  if (!voucher.isActive) throw new PricingError("Voucher sedang tidak aktif.");
  if (voucher.startsAt && now < voucher.startsAt) throw new PricingError("Voucher belum berlaku.");
  if (voucher.expiresAt && now > voucher.expiresAt) throw new PricingError("Voucher sudah kedaluwarsa.");
  if (voucher.quota !== null && voucher.quota !== undefined && voucher.usedCount >= voucher.quota) {
    throw new PricingError("Kuota voucher sudah habis.");
  }
  const minPurchase = toNum(voucher.minPurchase);
  if (subtotal < minPurchase) {
    throw new PricingError(`Minimal belanja untuk voucher ini Rp ${minPurchase.toLocaleString("id-ID")}.`);
  }
  const value = toNum(voucher.discountValue);
  let discount = voucher.discountType === "PERCENTAGE" ? (subtotal * value) / 100 : value;
  const maxDiscount = toNum(voucher.maxDiscount);
  if (voucher.discountType === "PERCENTAGE" && maxDiscount > 0) discount = Math.min(discount, maxDiscount);
  discount = round2(Math.max(0, Math.min(discount, subtotal)));
  return { voucher, discount };
}

export type ZoneLike = {
  name: string;
  fee: MoneyLike;
  minOrder: MoneyLike;
  freeDeliveryMin?: MoneyLike | null;
  isActive?: boolean;
};

export function calcDeliveryFee(subtotal: number, zone: ZoneLike | null | undefined, settingsMinOrder: MoneyLike = 0): { fee: number; minOrder: number; freeApplied: boolean } {
  if (!zone) throw new PricingError("Wilayah pengiriman belum dipilih atau belum dilayani.");
  if (zone.isActive === false) throw new PricingError("Zona pengiriman ini sedang tidak aktif.");
  const minOrder = Math.max(toNum(settingsMinOrder), toNum(zone.minOrder));
  if (subtotal < minOrder) {
    throw new PricingError(`Minimal pemesanan Rp ${minOrder.toLocaleString("id-ID")} untuk wilayah ${zone.name}.`);
  }
  const freeMin = toNum(zone.freeDeliveryMin);
  const freeApplied = freeMin > 0 && subtotal >= freeMin;
  const fee = freeApplied ? 0 : round2(Math.max(0, toNum(zone.fee)));
  return { fee, minOrder, freeApplied };
}

export function calcOrderTotal(args: { subtotal: number; discount?: number; deliveryFee?: number }): { subtotal: number; discount: number; deliveryFee: number; total: number } {
  const subtotal = round2(Math.max(0, args.subtotal));
  const discount = round2(Math.min(subtotal, Math.max(0, args.discount ?? 0)));
  const deliveryFee = round2(Math.max(0, args.deliveryFee ?? 0));
  return { subtotal, discount, deliveryFee, total: round2(subtotal - discount + deliveryFee) };
}

export function calcCashChange(total: number, received: number): { change: number; valid: boolean } {
  const t = round2(total);
  const r = round2(received);
  return { change: round2(r - t), valid: r >= t };
}
