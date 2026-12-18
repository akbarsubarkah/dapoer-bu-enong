import { describe, expect, it } from "vitest";
import {
  calcCashChange, calcDeliveryFee, calcOrderTotal, effectiveUnitPrice, PricingError, validateVoucher, type VoucherLike,
} from "@/lib/pricing";

const baseVoucher = (over: Partial<VoucherLike> = {}): VoucherLike => ({
  code: "HEMAT", discountType: "PERCENTAGE", discountValue: 10, minPurchase: 0, maxDiscount: null,
  quota: null, usedCount: 0, startsAt: null, expiresAt: null, isActive: true, ...over,
});

describe("effectiveUnitPrice", () => {
  it("memakai harga jual bila tidak ada promo", () => {
    expect(effectiveUnitPrice({ priceSell: 20000 })).toBe(20000);
  });
  it("memakai harga promo bila lebih murah", () => {
    expect(effectiveUnitPrice({ priceSell: 20000, pricePromo: 15000 })).toBe(15000);
  });
  it("mengabaikan promo yang lebih mahal atau nol", () => {
    expect(effectiveUnitPrice({ priceSell: 20000, pricePromo: 25000 })).toBe(20000);
    expect(effectiveUnitPrice({ priceSell: 20000, pricePromo: 0 })).toBe(20000);
  });
  it("menambahkan selisih harga varian", () => {
    expect(effectiveUnitPrice({ priceSell: 15000, pricePromo: 12000 }, 3000)).toBe(15000);
    expect(effectiveUnitPrice({ priceSell: 15000 }, 2500)).toBe(17500);
  });
  it("tidak pernah negatif", () => {
    expect(effectiveUnitPrice({ priceSell: 10000 }, -50000)).toBe(0);
  });
  it("menerima Decimal-like (string) sebagai uang", () => {
    expect(effectiveUnitPrice({ priceSell: "18000.50" as unknown as number })).toBe(18000.5);
  });
});

describe("validateVoucher", () => {
  const now = new Date("2026-12-16T05:00:00Z");
  it("menghitung diskon persen", () => {
    expect(validateVoucher(baseVoucher(), 100000, now).discount).toBe(10000);
  });
  it("membatasi diskon persen dengan maxDiscount", () => {
    expect(validateVoucher(baseVoucher({ maxDiscount: 5000, discountValue: 20 }), 100000, now).discount).toBe(5000);
  });
  it("diskon nominal tidak melebihi subtotal", () => {
    expect(validateVoucher(baseVoucher({ discountType: "FIXED", discountValue: 50000 }), 30000, now).discount).toBe(30000);
  });
  it("menolak voucher tidak ada / nonaktif", () => {
    expect(() => validateVoucher(null, 10000, now)).toThrow(PricingError);
    expect(() => validateVoucher(baseVoucher({ isActive: false }), 10000, now)).toThrow(/tidak aktif/i);
  });
  it("menolak sebelum mulai & setelah kedaluwarsa", () => {
    expect(() => validateVoucher(baseVoucher({ startsAt: new Date("2026-12-17T00:00:00Z") }), 10000, now)).toThrow(/belum berlaku/i);
    expect(() => validateVoucher(baseVoucher({ expiresAt: new Date("2026-12-15T00:00:00Z") }), 10000, now)).toThrow(/kedaluwarsa/i);
  });
  it("menolak kuota habis dan minimal belanja belum terpenuhi", () => {
    expect(() => validateVoucher(baseVoucher({ quota: 2, usedCount: 2 }), 10000, now)).toThrow(/kuota/i);
    expect(() => validateVoucher(baseVoucher({ minPurchase: 50000 }), 49999, now)).toThrow(/minimal belanja/i);
  });
  it("mengizinkan kuota masih tersedia & subtotal pas minimum", () => {
    expect(validateVoucher(baseVoucher({ quota: 2, usedCount: 1, minPurchase: 50000 }), 50000, now).discount).toBe(5000);
  });
});

describe("calcDeliveryFee", () => {
  it("menghitung tarif tetap zona", () => {
    const r = calcDeliveryFee(50000, { name: "Jiput", fee: 8000, minOrder: 15000 });
    expect(r).toEqual({ fee: 8000, minOrder: 15000, freeApplied: false });
  });
  it("gratis ongkir bila mencapai ambang", () => {
    const r = calcDeliveryFee(100000, { name: "Jiput", fee: 8000, minOrder: 0, freeDeliveryMin: 100000 });
    expect(r.fee).toBe(0);
    expect(r.freeApplied).toBe(true);
  });
  it("mengambil minimum order terbesar antara zona dan pengaturan bisnis", () => {
    const r = calcDeliveryFee(30000, { name: "Jiput", fee: 5000, minOrder: 10000 }, 25000);
    expect(r.minOrder).toBe(25000);
    expect(r.fee).toBe(5000);
    expect(() => calcDeliveryFee(20000, { name: "Jiput", fee: 5000, minOrder: 10000 }, 25000)).toThrow(/minimal pemesanan/i);
  });
  it("menolak zona tidak ada / nonaktif", () => {
    expect(() => calcDeliveryFee(10000, null)).toThrow(/wilayah pengiriman/i);
    expect(() => calcDeliveryFee(10000, { name: "X", fee: 1000, minOrder: 0, isActive: false })).toThrow(/tidak aktif/i);
  });
});

describe("calcOrderTotal & calcCashChange", () => {
  it("menghitung total pesanan", () => {
    expect(calcOrderTotal({ subtotal: 50000, discount: 5000, deliveryFee: 8000 })).toEqual({ subtotal: 50000, discount: 5000, deliveryFee: 8000, total: 53000 });
  });
  it("diskon dibatasi maksimal sebesar subtotal", () => {
    expect(calcOrderTotal({ subtotal: 20000, discount: 99999 }).total).toBe(0);
  });
  it("membulatkan nilai desimal", () => {
    expect(calcOrderTotal({ subtotal: 10000.555, discount: 0, deliveryFee: 0 }).total).toBe(10000.56);
  });
  it("menghitung kembalian tunai dan menolak uang kurang", () => {
    expect(calcCashChange(53000, 100000)).toEqual({ change: 47000, valid: true });
    expect(calcCashChange(53000, 53000)).toEqual({ change: 0, valid: true });
    expect(calcCashChange(53000, 50000)).toEqual({ change: -3000, valid: false });
  });
});
