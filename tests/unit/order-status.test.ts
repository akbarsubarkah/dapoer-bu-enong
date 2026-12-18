import { describe, expect, it } from "vitest";
import {
  ALLOWED_TRANSITIONS, TransitionError, canTransition, isBackwardTransition, nextStatuses, resolveTransition, statusProgressIndex,
} from "@/lib/order-status";

describe("canTransition", () => {
  it("admin dapat mengonfirmasi dan membatalkan pesanan PENDING", () => {
    expect(canTransition("PENDING", "CONFIRMED", { role: "ADMIN" })).toBe(true);
    expect(canTransition("PENDING", "CANCELLED", { role: "ADMIN" })).toBe(true);
  });
  it("dapur boleh menerima pesanan PENDING dari KDS tetapi tidak boleh membatalkan", () => {
    expect(canTransition("PENDING", "CONFIRMED", { role: "KITCHEN" })).toBe(true);
    expect(canTransition("PENDING", "CANCELLED", { role: "KITCHEN" })).toBe(false);
  });
  it("dapur dapat PREPARING & READY tetapi tidak OUT_FOR_DELIVERY/DELIVERED", () => {
    expect(canTransition("CONFIRMED", "PREPARING", { role: "KITCHEN" })).toBe(true);
    expect(canTransition("PREPARING", "READY", { role: "KITCHEN" })).toBe(true);
    expect(canTransition("READY", "OUT_FOR_DELIVERY", { role: "KITCHEN", fulfillment: "DELIVERY" })).toBe(false);
    expect(canTransition("READY", "DELIVERED", { role: "KITCHEN", fulfillment: "PICKUP" })).toBe(false);
  });
  it("kasir boleh OUT_FOR_DELIVERY & DELIVERED untuk pesanan delivery", () => {
    expect(canTransition("READY", "OUT_FOR_DELIVERY", { role: "CASHIER", fulfillment: "DELIVERY" })).toBe(true);
    expect(canTransition("OUT_FOR_DELIVERY", "DELIVERED", { role: "CASHIER", fulfillment: "DELIVERY" })).toBe(true);
  });
  it("READY → DELIVERED hanya untuk ambil di tempat / POS", () => {
    expect(canTransition("READY", "DELIVERED", { role: "ADMIN", fulfillment: "PICKUP" })).toBe(true);
    expect(canTransition("READY", "DELIVERED", { role: "ADMIN", fulfillment: "DELIVERY" })).toBe(false);
    expect(canTransition("READY", "OUT_FOR_DELIVERY", { role: "ADMIN", fulfillment: "PICKUP" })).toBe(false);
  });
  it("transisi mundur hanya untuk ADMIN", () => {
    expect(isBackwardTransition("PREPARING", "CONFIRMED")).toBe(true);
    expect(isBackwardTransition("READY", "PREPARING")).toBe(true);
    expect(canTransition("PREPARING", "CONFIRMED", { role: "ADMIN" })).toBe(true);
    expect(canTransition("PREPARING", "CONFIRMED", { role: "KITCHEN" })).toBe(false);
    expect(canTransition("READY", "PREPARING", { role: "KITCHEN" })).toBe(false);
  });
  it("status final tidak bisa berpindah lagi", () => {
    expect(canTransition("DELIVERED", "PREPARING", { role: "ADMIN" })).toBe(false);
    expect(canTransition("CANCELLED", "CONFIRMED", { role: "ADMIN" })).toBe(false);
    expect(ALLOWED_TRANSITIONS.DELIVERED).toEqual([]);
    expect(ALLOWED_TRANSITIONS.CANCELLED).toEqual([]);
  });
  it("tidak ada transisi ke status yang sama", () => {
    expect(canTransition("PREPARING", "PREPARING", { role: "ADMIN" })).toBe(false);
  });
});

describe("resolveTransition", () => {
  it("PENDING → PREPARING melewati CONFIRMED (dua langkah tercatat)", () => {
    expect(resolveTransition("PENDING", "PREPARING", { role: "KITCHEN", fulfillment: "DELIVERY" })).toEqual(["CONFIRMED", "PREPARING"]);
  });
  it("PENDING → DELIVERED ditolak (tidak boleh meloncat)", () => {
    expect(() => resolveTransition("PENDING", "DELIVERED", { role: "ADMIN", fulfillment: "DELIVERY" })).toThrow(TransitionError);
  });
  it("dapur tidak boleh revert READY → PREPARING", () => {
    expect(() => resolveTransition("READY", "PREPARING", { role: "KITCHEN" })).toThrow(/hanya dapat dilakukan Admin/i);
  });
  it("admin boleh revert READY → PREPARING", () => {
    expect(resolveTransition("READY", "PREPARING", { role: "ADMIN" })).toEqual(["PREPARING"]);
  });
  it("menolak status yang sama", () => {
    expect(() => resolveTransition("CONFIRMED", "CONFIRMED", { role: "ADMIN" })).toThrow(TransitionError);
  });
  it("delivery READY → DELIVERED ditolak, pickup diizinkan", () => {
    expect(() => resolveTransition("READY", "DELIVERED", { role: "ADMIN", fulfillment: "DELIVERY" })).toThrow(TransitionError);
    expect(resolveTransition("READY", "DELIVERED", { role: "ADMIN", fulfillment: "PICKUP" })).toEqual(["DELIVERED"]);
  });
});

describe("nextStatuses & progress", () => {
  it("nextStatuses admin untuk READY delivery berisi OUT_FOR_DELIVERY, CANCELLED, PREPARING", () => {
    const list = nextStatuses("READY", { role: "ADMIN", fulfillment: "DELIVERY" });
    expect(list).toContain("OUT_FOR_DELIVERY");
    expect(list).toContain("CANCELLED");
    expect(list).toContain("PREPARING");
    expect(list).not.toContain("DELIVERED");
  });
  it("nextStatuses dapur untuk CONFIRMED hanya PREPARING", () => {
    expect(nextStatuses("CONFIRMED", { role: "KITCHEN" })).toEqual(["PREPARING"]);
  });
  it("statusProgressIndex untuk stepper", () => {
    expect(statusProgressIndex("PENDING")).toBe(0);
    expect(statusProgressIndex("DELIVERED")).toBe(5);
    expect(statusProgressIndex("CANCELLED")).toBe(-1);
  });
});
