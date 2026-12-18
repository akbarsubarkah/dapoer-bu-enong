import type { UserRole } from "@prisma/client";

export type Permission =
  | "dashboard"
  | "orders.read" | "orders.write"
  | "kitchen"
  | "products.read" | "products.write"
  | "inventory.read" | "inventory.write"
  | "purchases.read" | "purchases.write"
  | "pos"
  | "customers.read" | "customers.write"
  | "deliveries.read" | "deliveries.write"
  | "promos.read" | "promos.write"
  | "finance.read" | "finance.write"
  | "reports.read"
  | "settings.read" | "settings.write"
  | "notifications.read" | "notifications.write"
  | "audit.read";

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  ADMIN: [
    "dashboard", "orders.read", "orders.write", "kitchen", "products.read", "products.write",
    "inventory.read", "inventory.write", "purchases.read", "purchases.write", "pos",
    "customers.read", "customers.write", "deliveries.read", "deliveries.write",
    "promos.read", "promos.write", "finance.read", "finance.write", "reports.read",
    "settings.read", "settings.write", "notifications.read", "notifications.write", "audit.read",
  ],
  CASHIER: [],
  KITCHEN: [],
  COURIER: [],
  CUSTOMER: [],
};

export function can(role: UserRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isStaffRole(role: UserRole | null | undefined): boolean {
  return role === "ADMIN";
}
