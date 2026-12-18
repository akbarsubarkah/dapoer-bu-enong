import { Prisma, type InventoryBalance, type InventoryItemType, type MovementType } from "@prisma/client";
import { prisma } from "./prisma";
import { ApiError } from "./errors";
import { formatNumber, round2, toNum } from "./format";
import { notifyAdminStockWhatsApp, notifyLowStockInApp } from "./notifications";
import { publish } from "./realtime";

type Db = Prisma.TransactionClient;

export type StockItem = { itemType: InventoryItemType; productId?: string | null; ingredientId?: string | null };

export function stockItemKey(item: StockItem): string {
  return item.itemType === "PRODUCT" ? `P:${item.productId}` : `I:${item.ingredientId}`;
}

export function roundQty(n: number): number {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

function cleanItem(item: StockItem): StockItem {
  if (item.itemType === "PRODUCT") {
    if (!item.productId) throw new ApiError("Produk wajib dipilih.", 422, "ITEM_REQUIRED");
    return { itemType: "PRODUCT", productId: item.productId, ingredientId: null };
  }
  if (!item.ingredientId) throw new ApiError("Bahan baku wajib dipilih.", 422, "ITEM_REQUIRED");
  return { itemType: "INGREDIENT", productId: null, ingredientId: item.ingredientId };
}

async function ensureBalance(tx: Db, raw: StockItem): Promise<InventoryBalance> {
  const item = cleanItem(raw);
  if (item.itemType === "PRODUCT") {
    const product = await tx.product.findUnique({ where: { id: item.productId! }, select: { id: true } });
    if (!product) throw new ApiError("Produk tidak ditemukan.", 404, "PRODUCT_NOT_FOUND");
    return tx.inventoryBalance.upsert({
      where: { productId: item.productId! },
      update: {},
      create: { itemType: "PRODUCT", productId: item.productId!, quantity: 0, minStock: 0 },
    });
  }
  const ingredient = await tx.ingredient.findUnique({ where: { id: item.ingredientId! }, select: { id: true, minStock: true } });
  if (!ingredient) throw new ApiError("Bahan baku tidak ditemukan.", 404, "INGREDIENT_NOT_FOUND");
  return tx.inventoryBalance.upsert({
    where: { ingredientId: item.ingredientId! },
    update: {},
    create: { itemType: "INGREDIENT", ingredientId: item.ingredientId!, quantity: 0, minStock: ingredient.minStock },
  });
}

/** Kunci baris saldo stok (SELECT ... FOR UPDATE) dalam urutan stabil untuk mencegah deadlock. */
export async function lockBalances(tx: Db, rawItems: StockItem[]): Promise<Map<string, InventoryBalance>> {
  const items = rawItems.map(cleanItem);
  const ensured: InventoryBalance[] = [];
  for (const item of items) ensured.push(await ensureBalance(tx, item));
  const ids = Array.from(new Set(ensured.map((b) => b.id))).sort();
  if (ids.length > 0) {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM inventory_balances WHERE id::text IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`);
  }
  const fresh = ids.length ? await tx.inventoryBalance.findMany({ where: { id: { in: ids } } }) : ensured;
  const map = new Map<string, InventoryBalance>();
  for (const b of fresh) map.set(b.itemType === "PRODUCT" ? `P:${b.productId}` : `I:${b.ingredientId}`, b);
  return map;
}

async function maybeWarnLowStock(
  tx: Db,
  args: { item: StockItem; itemName: string; oldQty: number; newQty: number; minStock: number }
): Promise<void> {
  const { oldQty, newQty, minStock, itemName, item } = args;
  let status: "LOW_STOCK" | "OUT_OF_STOCK" | null = null;
  if (newQty <= 0 && oldQty > 0) status = "OUT_OF_STOCK";
  else if (newQty > 0 && newQty <= minStock && oldQty > minStock) status = "LOW_STOCK";
  if (!status) return;

  const eventId = `${item.itemType === "PRODUCT" ? item.productId : item.ingredientId}:${status}:${Date.now()}`;
  await notifyLowStockInApp(tx, { status, itemName, remaining: formatNumber(newQty, 3), type: item.itemType });
  await notifyAdminStockWhatsApp(tx, {
    status, eventId, itemName,
    remaining: formatNumber(newQty, 3),
    minStock: formatNumber(minStock, 3),
  });
  publish("stock.low", { itemType: item.itemType, productId: item.productId ?? null, ingredientId: item.ingredientId ?? null, itemName, status, remaining: newQty });
}

async function applyDelta(
  tx: Db,
  args: {
    balance: InventoryBalance;
    item: StockItem;
    delta: number;
    movementType: MovementType;
    itemName: string;
    minStockOverride?: number;
    unitCost?: number | null;
    notes?: string | null;
    referenceType?: string | null;
    referenceId?: string | null;
    createdById?: string | null;
    skipLowStockWarning?: boolean;
  }
): Promise<InventoryBalance> {
  const item = cleanItem(args.item);
  const oldQty = roundQty(toNum(args.balance.quantity));
  const delta = roundQty(args.delta);
  if (delta === 0) return args.balance;
  const newQty = roundQty(oldQty + delta);
  const minStock = args.minStockOverride ?? toNum(args.balance.minStock);

  if (newQty < -0.0005) {
    throw new ApiError(
      `Stok ${args.itemName} tidak mencukupi (tersedia ${formatNumber(oldQty, 3)}, dibutuhkan ${formatNumber(Math.abs(delta), 3)}).`,
      409,
      "INSUFFICIENT_STOCK"
    );
  }

  const updated = await tx.inventoryBalance.update({
    where: { id: args.balance.id },
    data: { quantity: newQty, ...(args.minStockOverride !== undefined ? { minStock: args.minStockOverride } : {}) },
  });

  await tx.stockMovement.create({
    data: {
      itemType: item.itemType,
      productId: item.productId || null,
      ingredientId: item.ingredientId || null,
      movementType: args.movementType,
      quantity: delta,
      balanceAfter: newQty,
      unitCost: args.unitCost ?? null,
      referenceType: args.referenceType || null,
      referenceId: args.referenceId || null,
      notes: args.notes || null,
      createdById: args.createdById || null,
    },
  });

  if (!args.skipLowStockWarning && delta < 0) {
    await maybeWarnLowStock(tx, { item, itemName: args.itemName, oldQty, newQty, minStock });
  }
  return updated;
}

export async function stockIn(
  tx: Db,
  args: {
    itemType: InventoryItemType;
    productId?: string | null;
    ingredientId?: string | null;
    quantity: number;
    unitCost?: number;
    notes?: string;
    referenceType?: string;
    referenceId?: string;
    createdById?: string | null;
    movementType?: MovementType;
    minStock?: number;
  }
): Promise<InventoryBalance> {
  const item = cleanItem({ itemType: args.itemType, productId: args.productId, ingredientId: args.ingredientId });
  const qty = roundQty(args.quantity);
  if (!(qty > 0)) throw new ApiError("Jumlah stok masuk harus lebih dari 0.", 422, "INVALID_QUANTITY");

  const balances = await lockBalances(tx, [item]);
  const bal = balances.get(stockItemKey(item))!;
  let itemName = "";
  let unitCost: number | null = args.unitCost ?? null;

  if (item.itemType === "PRODUCT") {
    const p = await tx.product.findUnique({ where: { id: item.productId! }, select: { name: true, priceCost: true } });
    itemName = p?.name || "Produk";
    if (unitCost === null) unitCost = toNum(p?.priceCost);
  } else {
    const ing = await tx.ingredient.findUnique({
      where: { id: item.ingredientId! },
      select: { name: true, costPerUnit: true, minStock: true },
    });
    itemName = ing?.name || "Bahan baku";
    const oldQty = toNum(bal.quantity);
    const oldCost = toNum(ing?.costPerUnit);
    const inCost = unitCost ?? oldCost;
    const newQty = oldQty + qty;
    const shouldAverage =
      args.movementType !== "SALE_REVERT" && (args.unitCost !== undefined || args.movementType === "PURCHASE" || args.movementType === "INITIAL");
    if (newQty > 0 && shouldAverage && inCost >= 0) {
      const newCost = Math.round(((oldQty * oldCost + qty * inCost) / newQty) * 10000) / 10000;
      await tx.ingredient.update({ where: { id: item.ingredientId! }, data: { costPerUnit: newCost } });
    }
    unitCost = inCost;
  }

  const movementType: MovementType =
    args.movementType ?? (args.referenceType === "PURCHASE" ? "PURCHASE" : "IN");

  const updated = await applyDelta(tx, {
    balance: bal,
    item,
    delta: qty,
    movementType,
    itemName,
    unitCost,
    notes: args.notes,
    referenceType: args.referenceType,
    referenceId: args.referenceId,
    createdById: args.createdById,
    minStockOverride: args.minStock,
  });

  publish("stock.updated", {
    itemType: item.itemType, productId: item.productId ?? null, ingredientId: item.ingredientId ?? null,
    quantity: toNum(updated.quantity), movementType,
  });
  return updated;
}

export async function adjustStock(
  tx: Db,
  args: {
    itemType: InventoryItemType;
    productId?: string | null;
    ingredientId?: string | null;
    mode: "delta" | "set";
    quantity: number;
    movementType: "ADJUSTMENT" | "WASTE" | "OPNAME" | "RETURN";
    reason: string;
    createdById?: string | null;
  }
): Promise<InventoryBalance> {
  const item = cleanItem({ itemType: args.itemType, productId: args.productId, ingredientId: args.ingredientId });
  const balances = await lockBalances(tx, [item]);
  const bal = balances.get(stockItemKey(item))!;
  const oldQty = roundQty(toNum(bal.quantity));

  let itemName = "";
  let unitCost = 0;
  if (item.itemType === "PRODUCT") {
    const p = await tx.product.findUnique({ where: { id: item.productId! }, select: { name: true, priceCost: true } });
    itemName = p?.name || "Produk";
    unitCost = toNum(p?.priceCost);
  } else {
    const ing = await tx.ingredient.findUnique({ where: { id: item.ingredientId! }, select: { name: true, costPerUnit: true } });
    itemName = ing?.name || "Bahan baku";
    unitCost = toNum(ing?.costPerUnit);
  }

  let delta: number;
  let movementType: MovementType = args.movementType;

  if (args.mode === "set") {
    if (args.quantity < 0) throw new ApiError("Stok hasil opname tidak boleh negatif.", 422, "INVALID_QUANTITY");
    delta = roundQty(args.quantity - oldQty);
    movementType = args.movementType === "ADJUSTMENT" ? "OPNAME" : args.movementType;
    if (movementType === "WASTE" || movementType === "RETURN") movementType = "OPNAME";
  } else {
    delta =
      args.movementType === "WASTE" || args.movementType === "RETURN"
        ? -Math.abs(roundQty(args.quantity))
        : roundQty(args.quantity);
  }

  if (delta === 0) return bal;
  if (oldQty + delta < 0) {
    throw new ApiError(
      `Stok ${itemName} tidak boleh negatif (tersedia ${formatNumber(oldQty, 3)}, perubahan ${formatNumber(delta, 3)}).`,
      422,
      "NEGATIVE_STOCK"
    );
  }

  const updated = await applyDelta(tx, {
    balance: bal,
    item,
    delta,
    movementType,
    itemName,
    unitCost,
    notes: args.reason,
    referenceType: "ADJUSTMENT",
    createdById: args.createdById,
  });

  publish("stock.updated", {
    itemType: item.itemType, productId: item.productId ?? null, ingredientId: item.ingredientId ?? null,
    quantity: toNum(updated.quantity), movementType,
  });
  return updated;
}

/**
 * Mengurangi stok produk jadi DAN bahan baku (sesuai resep aktif) untuk sebuah pesanan.
 * Idempoten: hanya berjalan satu kali (dijaga order.stockDeductedAt) dan berjalan dalam transaksi.
 */
export async function deductOrderStock(
  tx: Db,
  orderId: string,
  actorId?: string | null
): Promise<{ alreadyDeducted: boolean; deducted: number }> {
  const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  if (order.stockDeductedAt) return { alreadyDeducted: true, deducted: 0 };
  if (order.status === "CANCELLED") {
    throw new ApiError("Pesanan yang dibatalkan tidak dapat mengurangi stok.", 409, "ORDER_CANCELLED");
  }

  const productIds = Array.from(new Set(order.items.map((i) => i.productId).filter((x): x is string => Boolean(x))));
  const products = productIds.length
    ? await tx.product.findMany({
        where: { id: { in: productIds } },
        include: {
          recipe: { include: { items: { include: { ingredient: true, unit: true } } } },
        },
      })
    : [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  const productReq = new Map<string, number>();
  const ingredientReq = new Map<string, { qty: number; name: string }>();

  for (const item of order.items) {
    if (!item.productId) continue;
    const p = productMap.get(item.productId);
    if (!p) continue;
    if (p.trackStock) productReq.set(p.id, (productReq.get(p.id) || 0) + item.quantity);
    const recipe = p.recipe;
    if (recipe && recipe.isActive && recipe.items.length > 0) {
      const yieldQty = toNum(recipe.yieldQty) > 0 ? toNum(recipe.yieldQty) : 1;
      for (const ri of recipe.items) {
        const need = (toNum(ri.quantity) / yieldQty) * item.quantity;
        if (need <= 0) continue;
        const cur = ingredientReq.get(ri.ingredientId);
        ingredientReq.set(ri.ingredientId, { qty: (cur?.qty || 0) + need, name: ri.ingredient.name });
      }
    }
  }

  const stockItems: StockItem[] = [
    ...Array.from(productReq.keys()).map((id) => ({ itemType: "PRODUCT" as const, productId: id })),
    ...Array.from(ingredientReq.keys()).map((id) => ({ itemType: "INGREDIENT" as const, ingredientId: id })),
  ];

  if (stockItems.length === 0) {
    await tx.order.update({ where: { id: orderId }, data: { stockDeductedAt: new Date() } });
    return { alreadyDeducted: false, deducted: 0 };
  }

  const balances = await lockBalances(tx, stockItems);

  const shortages: { name: string; needed: number; available: number }[] = [];
  for (const [pid, qty] of productReq) {
    const bal = balances.get(`P:${pid}`)!;
    const available = toNum(bal.quantity);
    if (available + 0.0005 < qty) {
      shortages.push({ name: productMap.get(pid)?.name || "Produk", needed: qty, available: roundQty(available) });
    }
  }
  for (const [iid, req] of ingredientReq) {
    const bal = balances.get(`I:${iid}`)!;
    const available = toNum(bal.quantity);
    if (available + 0.0005 < req.qty) {
      shortages.push({ name: req.name, needed: roundQty(req.qty), available: roundQty(available) });
    }
  }
  if (shortages.length > 0) {
    throw new ApiError(
      "Stok tidak mencukupi: " + shortages.map((s) => `${s.name} butuh ${formatNumber(s.needed, 3)} tersedia ${formatNumber(s.available, 3)}`).join("; "),
      409,
      "INSUFFICIENT_STOCK",
      { shortages }
    );
  }

  for (const [pid, qty] of productReq) {
    const bal = balances.get(`P:${pid}`)!;
    const p = productMap.get(pid)!;
    await applyDelta(tx, {
      balance: bal, item: { itemType: "PRODUCT", productId: pid }, delta: -qty, movementType: "SALE",
      unitCost: toNum(p.priceCost), notes: `Penjualan ${order.orderNumber}`,
      referenceType: "ORDER", referenceId: orderId, createdById: actorId || null, itemName: p.name,
    });
    await tx.product.update({ where: { id: pid }, data: { soldCount: { increment: qty } } });
  }

  for (const [iid, req] of ingredientReq) {
    const bal = balances.get(`I:${iid}`)!;
    const ing = await tx.ingredient.findUnique({ where: { id: iid }, select: { costPerUnit: true } });
    await applyDelta(tx, {
      balance: bal, item: { itemType: "INGREDIENT", ingredientId: iid }, delta: -req.qty, movementType: "SALE",
      unitCost: toNum(ing?.costPerUnit), notes: `Penjualan ${order.orderNumber}`,
      referenceType: "ORDER", referenceId: orderId, createdById: actorId || null, itemName: req.name,
    });
  }

  await tx.order.update({ where: { id: orderId }, data: { stockDeductedAt: new Date() } });
  return { alreadyDeducted: false, deducted: stockItems.length };
}

/** Mengembalikan stok persis seperti yang dikurangi saat penjualan (membalik mutasi SALE pesanan). */
export async function restoreOrderStock(
  tx: Db,
  orderId: string,
  actorId?: string | null
): Promise<{ restored: boolean }> {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw new ApiError("Pesanan tidak ditemukan.", 404, "ORDER_NOT_FOUND");
  if (!order.stockDeductedAt || order.stockRestoredAt) return { restored: false };

  const sales = await tx.stockMovement.findMany({
    where: { referenceType: "ORDER", referenceId: orderId, movementType: "SALE" },
  });
  if (sales.length === 0) {
    await tx.order.update({ where: { id: orderId }, data: { stockRestoredAt: new Date() } });
    return { restored: false };
  }

  type Agg = { item: StockItem; qty: number; unitCost: number | null };
  const agg = new Map<string, Agg>();
  for (const m of sales) {
    const item: StockItem =
      m.itemType === "PRODUCT" ? { itemType: "PRODUCT", productId: m.productId } : { itemType: "INGREDIENT", ingredientId: m.ingredientId };
    if (!item.productId && !item.ingredientId) continue;
    const key = stockItemKey(item);
    const cur = agg.get(key);
    if (cur) cur.qty += Math.abs(toNum(m.quantity));
    else agg.set(key, { item, qty: Math.abs(toNum(m.quantity)), unitCost: m.unitCost === null ? null : toNum(m.unitCost) });
  }
  if (agg.size === 0) {
    await tx.order.update({ where: { id: orderId }, data: { stockRestoredAt: new Date() } });
    return { restored: false };
  }

  const balances = await lockBalances(tx, Array.from(agg.values()).map((a) => a.item));
  for (const [key, a] of agg) {
    const bal = balances.get(key)!;
    let name = "";
    let unitCost = a.unitCost;
    if (a.item.itemType === "PRODUCT") {
      const p = await tx.product.findUnique({ where: { id: a.item.productId! }, select: { name: true, soldCount: true } });
      name = p?.name || "Produk";
      const dec = Math.min(p?.soldCount || 0, Math.round(a.qty));
      if (dec > 0) await tx.product.update({ where: { id: a.item.productId! }, data: { soldCount: { decrement: dec } } });
    } else {
      const ing = await tx.ingredient.findUnique({ where: { id: a.item.ingredientId! }, select: { name: true, costPerUnit: true } });
      name = ing?.name || "Bahan baku";
      if (unitCost === null) unitCost = toNum(ing?.costPerUnit);
    }
    await applyDelta(tx, {
      balance: bal, item: a.item, delta: a.qty, movementType: "SALE_REVERT",
      unitCost, notes: `Pembatalan ${order.orderNumber}`,
      referenceType: "ORDER", referenceId: orderId, createdById: actorId || null, itemName: name,
    });
  }

  await tx.order.update({ where: { id: orderId }, data: { stockRestoredAt: new Date() } });
  return { restored: true };
}

// ── Ringkasan inventaris untuk API & halaman admin ─────────────────

export type InventoryRow = {
  key: string;
  itemType: InventoryItemType;
  id: string;
  name: string;
  sku: string | null;
  categoryName: string | null;
  unit: string;
  unitId: string | null;
  quantity: number;
  minStock: number;
  costPerUnit: number;
  value: number;
  status: "OUT" | "LOW" | "OK";
  isActive: boolean;
  isAvailable?: boolean;
  balanceId: string | null;
};

function stockStatus(qty: number, minStock: number): "OUT" | "LOW" | "OK" {
  if (qty <= 0) return "OUT";
  if (minStock > 0 && qty <= minStock) return "LOW";
  return "OK";
}

export async function getInventoryOverview(): Promise<{ products: InventoryRow[]; ingredients: InventoryRow[]; lowStock: InventoryRow[]; totalValue: number }> {
  const [products, ingredients, balances] = await Promise.all([
    prisma.product.findMany({
      where: { deletedAt: null },
      include: { category: true, unit: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.ingredient.findMany({
      where: { deletedAt: null },
      include: { unit: true },
      orderBy: { name: "asc" },
    }),
    prisma.inventoryBalance.findMany(),
  ]);

  const byProduct = new Map(balances.filter((b) => b.productId).map((b) => [b.productId as string, b]));
  const byIngredient = new Map(balances.filter((b) => b.ingredientId).map((b) => [b.ingredientId as string, b]));

  const productRows: InventoryRow[] = products.map((p) => {
    const bal = byProduct.get(p.id);
    const qty = bal ? toNum(bal.quantity) : 0;
    const minStock = bal ? toNum(bal.minStock) : 0;
    const cost = toNum(p.priceCost);
    return {
      key: `P:${p.id}`, itemType: "PRODUCT", id: p.id, name: p.name, sku: p.sku, categoryName: p.category?.name ?? null,
      unit: p.unit?.symbol || "pcs", unitId: p.unitId, quantity: qty, minStock, costPerUnit: cost, value: round2(qty * cost),
      status: stockStatus(qty, minStock), isActive: p.isActive, isAvailable: p.isAvailable, balanceId: bal?.id ?? null,
    };
  });

  const ingredientRows: InventoryRow[] = ingredients.map((ing) => {
    const bal = byIngredient.get(ing.id);
    const qty = bal ? toNum(bal.quantity) : 0;
    const minStock = bal ? toNum(bal.minStock) : toNum(ing.minStock);
    const cost = toNum(ing.costPerUnit);
    return {
      key: `I:${ing.id}`, itemType: "INGREDIENT", id: ing.id, name: ing.name, sku: ing.sku, categoryName: null,
      unit: ing.unit?.symbol || "unit", unitId: ing.unitId, quantity: qty, minStock, costPerUnit: cost, value: round2(qty * cost),
      status: stockStatus(qty, minStock), isActive: ing.isActive, balanceId: bal?.id ?? null,
    };
  });

  const lowStock = [...productRows, ...ingredientRows].filter((r) => r.status !== "OK" && r.isActive);
  const totalValue = round2([...productRows, ...ingredientRows].reduce((acc, r) => acc + r.value, 0));

  return { products: productRows, ingredients: ingredientRows, lowStock, totalValue };
}
