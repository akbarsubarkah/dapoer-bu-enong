"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type CartItem = {
  key: string;
  productId: string;
  slug: string;
  name: string;
  image: string | null;
  unitPrice: number;
  variantId: string | null;
  variantName: string | null;
  quantity: number;
  notes?: string;
};

export type AddToCartInput = {
  productId: string; slug: string; name: string; image: string | null; unitPrice: number;
  variantId?: string | null; variantName?: string | null; notes?: string; quantity?: number;
};

type CartContextValue = {
  ready: boolean;
  items: CartItem[];
  count: number;
  subtotal: number;
  voucherCode: string;
  setVoucherCode: (code: string) => void;
  addItem: (input: AddToCartInput) => void;
  updateQty: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const ITEMS_KEY = "dbe_cart_v1";
const VOUCHER_KEY = "dbe_voucher_v1";

function makeKey(productId: string, variantId?: string | null, notes?: string) {
  return [productId, variantId || "-", (notes || "").trim().toLowerCase()].join("|");
}

function sanitize(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  const out: CartItem[] = [];
  for (const it of raw) {
    if (!it || typeof it !== "object") continue;
    const x = it as Record<string, unknown>;
    if (typeof x.productId !== "string" || typeof x.name !== "string") continue;
    const qty = Math.max(1, Math.min(50, Math.round(Number(x.quantity) || 1)));
    const unitPrice = Math.max(0, Math.round(Number(x.unitPrice) || 0));
    out.push({
      key: typeof x.key === "string" ? x.key : makeKey(x.productId, x.variantId as string | null, x.notes as string | undefined),
      productId: x.productId, slug: typeof x.slug === "string" ? x.slug : x.productId,
      name: x.name, image: typeof x.image === "string" ? x.image : null,
      unitPrice, variantId: typeof x.variantId === "string" ? x.variantId : null,
      variantName: typeof x.variantName === "string" ? x.variantName : null,
      quantity: qty, notes: typeof x.notes === "string" && x.notes ? x.notes : undefined,
    });
  }
  return out;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [voucherCode, setVoucherCodeState] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(ITEMS_KEY);
      if (stored) setItems(sanitize(JSON.parse(stored)));
      const v = window.localStorage.getItem(VOUCHER_KEY);
      if (v) setVoucherCodeState(v);
    } catch { /* localStorage tidak tersedia */ }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(ITEMS_KEY, JSON.stringify(items)); } catch { /* ignore */ }
  }, [items, ready]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (voucherCode) window.localStorage.setItem(VOUCHER_KEY, voucherCode);
      else window.localStorage.removeItem(VOUCHER_KEY);
    } catch { /* ignore */ }
  }, [voucherCode, ready]);

  const addItem = useCallback((input: AddToCartInput) => {
    const qty = Math.max(1, Math.min(50, Math.round(input.quantity || 1)));
    const notes = input.notes?.trim() || undefined;
    const key = makeKey(input.productId, input.variantId, notes);
    setItems((prev) => {
      const existing = prev.find((i) => i.key === key);
      if (existing) {
        return prev.map((i) => (i.key === key ? { ...i, quantity: Math.min(50, i.quantity + qty), unitPrice: input.unitPrice } : i));
      }
      return [...prev, {
        key, productId: input.productId, slug: input.slug, name: input.name, image: input.image || null,
        unitPrice: input.unitPrice, variantId: input.variantId || null, variantName: input.variantName || null,
        quantity: qty, notes,
      }];
    });
  }, []);

  const updateQty = useCallback((key: string, quantity: number) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: Math.max(1, Math.min(50, Math.round(quantity) || 1)) } : i)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((prev) => prev.filter((i) => i.key !== key));
  }, []);

  const clearCart = useCallback(() => {
    setItems([]);
    setVoucherCodeState("");
  }, []);

  const setVoucherCode = useCallback((code: string) => {
    setVoucherCodeState(code.trim().toUpperCase());
  }, []);

  const value = useMemo<CartContextValue>(() => {
    const count = items.reduce((acc, i) => acc + i.quantity, 0);
    const subtotal = items.reduce((acc, i) => acc + i.unitPrice * i.quantity, 0);
    return { ready, items, count, subtotal, voucherCode, setVoucherCode, addItem, updateQty, removeItem, clearCart };
  }, [items, ready, voucherCode, setVoucherCode, addItem, updateQty, removeItem, clearCart]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart harus dipakai di dalam CartProvider");
  return ctx;
}
