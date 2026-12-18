import { describe, expect, it } from "vitest";
import { loginSchema, onlineOrderSchema, posOrderSchema, registerSchema, settingsUpdateSchema, voucherValidateSchema, zoneSchema } from "@/lib/validation";

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const VARIANT_ID = "22222222-2222-4222-8222-222222222222";
const ZONE_ID = "33333333-3333-4333-8333-333333333333";

const validOrder = {
  customerName: "Ibu Ani", customerPhone: "081234567890", customerEmail: null,
  address: "Jl. Raya Jiput No. 1", zoneId: ZONE_ID, kecamatan: "Jiput", village: "Jiput", landmark: "",
  lat: null, lng: null, notes: "", scheduleType: "ASAP" as const, paymentMethod: "COD" as const,
  items: [{ productId: PRODUCT_ID, variantId: VARIANT_ID, quantity: 2, notes: "pedas" }],
};

describe("onlineOrderSchema", () => {
  it("menerima payload valid", () => {
    const r = onlineOrderSchema.safeParse(validOrder);
    expect(r.success).toBe(true);
  });
  it("menolak keranjang kosong", () => {
    const r = onlineOrderSchema.safeParse({ ...validOrder, items: [] });
    expect(r.success).toBe(false);
  });
  it("menolak nomor telepon tidak valid", () => {
    const r = onlineOrderSchema.safeParse({ ...validOrder, customerPhone: "12345" });
    expect(r.success).toBe(false);
  });
  it("menolak jadwal di masa lalu", () => {
    const r = onlineOrderSchema.safeParse({ ...validOrder, scheduleType: "SCHEDULED", scheduledAt: "2020-01-01T10:00:00+07:00" });
    expect(r.success).toBe(false);
  });
  it("menolak jadwal tanpa waktu", () => {
    const r = onlineOrderSchema.safeParse({ ...validOrder, scheduleType: "SCHEDULED", scheduledAt: null });
    expect(r.success).toBe(false);
  });
  it("menerima jadwal masa depan", () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const r = onlineOrderSchema.safeParse({ ...validOrder, scheduleType: "SCHEDULED", scheduledAt: future });
    expect(r.success).toBe(true);
  });
});

describe("posOrderSchema", () => {
  it("menerima transaksi POS tanpa data pelanggan", () => {
    const r = posOrderSchema.safeParse({ items: [{ productId: PRODUCT_ID, variantId: null, quantity: 1 }], paymentMethod: "CASH", receivedAmount: 50000 });
    expect(r.success).toBe(true);
  });
  it("menolak metode pembayaran tidak dikenal", () => {
    const r = posOrderSchema.safeParse({ items: [{ productId: PRODUCT_ID, variantId: null, quantity: 1 }], paymentMethod: "CRYPTO" });
    expect(r.success).toBe(false);
  });
});

describe("auth & settings schema", () => {
  it("loginSchema butuh email valid & password", () => {
    expect(loginSchema.safeParse({ email: "admin@dapoerbuenong.id", password: "rahasia" }).success).toBe(true);
    expect(loginSchema.safeParse({ email: "bukan-email", password: "x" }).success).toBe(false);
    expect(loginSchema.safeParse({ email: "a@b.co", password: "" }).success).toBe(false);
  });
  it("registerSchema mensyaratkan password minimal 8 karakter", () => {
    const ok = registerSchema.safeParse({ name: "Budi", email: "budi@example.com", phone: "081234567890", password: "12345678" });
    expect(ok.success).toBe(true);
    const bad = registerSchema.safeParse({ name: "Budi", email: "budi@example.com", phone: "081234567890", password: "1234567" });
    expect(bad.success).toBe(false);
  });
  it("settingsUpdateSchema menerima patch parsial & menolak jam salah format", () => {
    expect(settingsUpdateSchema.safeParse({ tagline: "Baru" }).success).toBe(true);
    expect(settingsUpdateSchema.safeParse({ hoursOpen: "8:00" }).success).toBe(false);
    expect(settingsUpdateSchema.safeParse({ operatingDays: [1, 2, 3] }).success).toBe(true);
    expect(settingsUpdateSchema.safeParse({ operatingDays: [9] }).success).toBe(false);
  });
  it("zoneSchema mengisi default dengan benar", () => {
    const r = zoneSchema.safeParse({ name: "Jiput", kecamatan: "Jiput" });
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.fee).toBe(0);
      expect(r.data.villages).toEqual([]);
      expect(r.data.isActive).toBe(true);
    }
  });
  it("voucherValidateSchema membutuhkan subtotal >= 0", () => {
    expect(voucherValidateSchema.safeParse({ code: "HEMAT10", subtotal: 50000 }).success).toBe(true);
    expect(voucherValidateSchema.safeParse({ code: "HEMAT10", subtotal: -1 }).success).toBe(false);
  });
});
