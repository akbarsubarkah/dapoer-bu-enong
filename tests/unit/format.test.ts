import { describe, expect, it } from "vitest";
import {
  formatRupiah, normalizePhone, parseRange, round2, slugify, toNum, waLink, wibEndOfDay, wibStartOfDay, ymdCompactWIB, ymdWIB,
} from "@/lib/format";

describe("konversi & pembulatan uang", () => {
  it("toNum menangani number/string/null/Decimal-like", () => {
    expect(toNum(15000)).toBe(15000);
    expect(toNum("15000.25")).toBe(15000.25);
    expect(toNum(null)).toBe(0);
    expect(toNum(undefined)).toBe(0);
    expect(toNum({ toString: () => "2500" } as unknown as number)).toBe(2500);
  });
  it("round2 membulatkan dua desimal", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(2.675)).toBe(2.68);
    expect(round2(1000)).toBe(1000);
  });
  it("formatRupiah format Indonesia", () => {
    expect(formatRupiah(20000)).toContain("20.000");
    expect(formatRupiah(20000)).toMatch(/^Rp/);
    expect(formatRupiah(0)).toContain("0");
  });
});

describe("waktu WIB (UTC+7)", () => {
  it("ymdWIB menggeser tanggal UTC ke WIB", () => {
    expect(ymdWIB(new Date("2026-12-16T17:30:00Z"))).toBe("2026-12-17");
    expect(ymdWIB(new Date("2026-12-16T16:59:59Z"))).toBe("2026-12-16");
    expect(ymdCompactWIB(new Date("2026-12-16T03:00:00Z"))).toBe("20261216");
  });
  it("wibStartOfDay & wibEndOfDay", () => {
    expect(wibStartOfDay("2026-12-16").toISOString()).toBe("2026-12-15T17:00:00.000Z");
    expect(wibEndOfDay("2026-12-16").toISOString()).toBe("2026-12-16T17:00:00.000Z");
  });
  it("parseRange default 30 hari berakhir hari ini (WIB)", () => {
    const now = new Date("2026-12-16T10:00:00Z");
    const r = parseRange(new URLSearchParams(), 30, now);
    expect(r.toYmd).toBe("2026-12-16");
    expect(r.fromYmd).toBe("2026-11-17");
    expect(r.to.toISOString()).toBe("2026-12-16T17:00:00.000Z");
  });
  it("parseRange menukar rentang terbalik & mengabaikan tanggal tidak valid", () => {
    const r = parseRange(new URLSearchParams("from=2026-12-20&to=2026-12-10"), 7);
    expect(r.fromYmd).toBe("2026-12-10");
    expect(r.toYmd).toBe("2026-12-10");
    const r2 = parseRange(new URLSearchParams("from=abc&to=xyz"), 7, new Date("2026-12-16T10:00:00Z"));
    expect(r2.toYmd).toBe("2026-12-16");
  });
});

describe("telepon, WhatsApp, slug", () => {
  it("normalizePhone mengubah 08xx menjadi 628xx", () => {
    expect(normalizePhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizePhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizePhone("62812 3456 7890")).toBe("6281234567890");
  });
  it("waLink membuat tautan click-to-chat dengan pesan terenkode", () => {
    expect(waLink("08123456789", "Halo kak")).toBe("https://wa.me/628123456789?text=Halo%20kak");
    expect(waLink("628123456789")).toBe("https://wa.me/628123456789");
  });
  it("slugify aman untuk URL", () => {
    expect(slugify("Ayam Goreng Spesial")).toBe("ayam-goreng-spesial");
    expect(slugify("  Es Teh Manis  ")).toBe("es-teh-manis");
  });
});
