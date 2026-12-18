import type { FulfillmentType, OrderSource, OrderStatus, UserRole } from "@prisma/client";

export type TransitionActorRole = UserRole | "SYSTEM";

export const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["READY", "CANCELLED", "CONFIRMED"], // CONFIRMED = revert khusus ADMIN
  READY: ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED", "PREPARING"], // PREPARING = revert khusus ADMIN
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

/** Transisi mundur hanya boleh dilakukan ADMIN (revert dari kitchen). */
export const BACKWARD_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PREPARING: ["CONFIRMED"],
  READY: ["PREPARING"],
};

const STAFF_OPERATIONAL: TransitionActorRole[] = ["ADMIN", "CASHIER", "SYSTEM"];
const KITCHEN_ROLES: TransitionActorRole[] = ["ADMIN", "KITCHEN", "SYSTEM"];

export class TransitionError extends Error {
  status = 422;
  code = "INVALID_TRANSITION";
}

export function isBackwardTransition(from: OrderStatus, to: OrderStatus): boolean {
  return (BACKWARD_TRANSITIONS[from] || []).includes(to);
}

export function canTransition(
  from: OrderStatus,
  to: OrderStatus,
  opts: { role: TransitionActorRole; fulfillment?: FulfillmentType; source?: OrderSource }
): boolean {
  if (from === to) return false;
  const { role, fulfillment = "DELIVERY" } = opts;

  if (isBackwardTransition(from, to)) return role === "ADMIN";

  if (!ALLOWED_TRANSITIONS[from].includes(to)) return false;

  // Aturan kontekstual
  if (to === "OUT_FOR_DELIVERY" && fulfillment !== "DELIVERY") return false;
  if (from === "READY" && to === "DELIVERED" && fulfillment === "DELIVERY") return false;

  switch (to) {
    case "CONFIRMED":
      // Dapur boleh menerima pesanan baru dari Kitchen Display (PENDING → CONFIRMED → PREPARING).
      return STAFF_OPERATIONAL.includes(role) || role === "KITCHEN";
    case "CANCELLED":
      return STAFF_OPERATIONAL.includes(role);
    case "PREPARING":
      return KITCHEN_ROLES.includes(role) || STAFF_OPERATIONAL.includes(role);
    case "READY":
      return KITCHEN_ROLES.includes(role) || STAFF_OPERATIONAL.includes(role);
    case "OUT_FOR_DELIVERY":
      return STAFF_OPERATIONAL.includes(role);
    case "DELIVERED":
      return STAFF_OPERATIONAL.includes(role);
    default:
      return false;
  }
}

/**
 * Mengembalikan daftar langkah status yang harus dijalankan.
 * PENDING → PREPARING otomatis melewati CONFIRMED (dua riwayat tercatat).
 */
export function resolveTransition(
  from: OrderStatus,
  to: OrderStatus,
  opts: { role: TransitionActorRole; fulfillment?: FulfillmentType; source?: OrderSource }
): OrderStatus[] {
  if (from === to) throw new TransitionError(`Pesanan sudah berstatus ${to}.`);

  if (from === "PENDING" && to === "PREPARING") {
    if (!KITCHEN_ROLES.includes(opts.role) && !STAFF_OPERATIONAL.includes(opts.role)) {
      throw new TransitionError("Anda tidak berwenang memproses pesanan ini.");
    }
    const confirmAllowed = canTransition("PENDING", "CONFIRMED", opts);
    const prepAllowed = canTransition("CONFIRMED", "PREPARING", opts);
    if (!confirmAllowed || !prepAllowed) throw new TransitionError("Transisi tidak diizinkan.");
    return ["CONFIRMED", "PREPARING"];
  }

  if (isBackwardTransition(from, to)) {
    if (opts.role !== "ADMIN") {
      throw new TransitionError("Mengembalikan pesanan ke status sebelumnya hanya dapat dilakukan Admin.");
    }
    return [to];
  }

  if (!canTransition(from, to, opts)) {
    throw new TransitionError(
      `Perubahan status dari ${from} ke ${to} tidak diizinkan untuk peran ${opts.role}.`
    );
  }
  return [to];
}

export function nextStatuses(
  from: OrderStatus,
  opts: { role: TransitionActorRole; fulfillment?: FulfillmentType }
): OrderStatus[] {
  return ALLOWED_TRANSITIONS[from].filter(
    (to) => to !== from && canTransition(from, to, opts)
  );
}

/** Urutan tahap untuk stepper pelacakan. CANCELLED ditangani terpisah. */
export const STATUS_PROGRESS: OrderStatus[] = [
  "PENDING", "CONFIRMED", "PREPARING", "READY", "OUT_FOR_DELIVERY", "DELIVERED",
];

export function statusProgressIndex(status: OrderStatus): number {
  if (status === "CANCELLED") return -1;
  return STATUS_PROGRESS.indexOf(status);
}
