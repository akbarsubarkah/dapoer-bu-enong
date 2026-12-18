import type { OrderStatus, PaymentMethod } from "@prisma/client";
import { prisma } from "./prisma";
import {
  addDays, addMonths, DAY_MS, formatDayShort, formatMonthShort, monthRangeWIB, round2,
  startOfWeekWIB, toNum, todayRangeWIB, wibStartOfDay, ymdWIB,
} from "./format";
import { getInventoryOverview } from "./stock-service";

export type DailyRow = {
  date: string; label: string; omzet: number; discount: number; refunds: number;
  hpp: number; expenses: number; grossProfit: number; netProfit: number; orders: number;
};

export type ProductSalesRow = {
  productId: string | null; productName: string; quantity: number; revenue: number; hpp: number; profit: number;
};

export type FinanceSummary = {
  from: string; to: string;
  omzet: number; discount: number; refunds: number; netSales: number;
  hpp: number; grossProfit: number; grossMarginPct: number;
  expensesTotal: number; netProfit: number; netMarginPct: number;
  deliveryIncome: number;
  cashReceived: number; receivables: number; receivableOrders: number;
  purchasesTotal: number; inventoryValue: number;
  realizedOrderCount: number; avgOrderValue: number; itemsSold: number;
  expensesByCategory: { categoryId: string; categoryName: string; amount: number }[];
  paymentDistribution: { method: string; amount: number; count: number }[];
  topProducts: ProductSalesRow[];
  daily: DailyRow[];
};

function dayRangeList(from: Date, to: Date): string[] {
  const out: string[] = [];
  let cursor = wibStartOfDay(from);
  const end = wibStartOfDay(addDays(to, -1));
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard < 800) {
    out.push(ymdWIB(cursor));
    cursor = addDays(cursor, 1);
    guard++;
  }
  return out;
}

/**
 * Ringkasan keuangan.
 * Definisi:
 * - Omzet = total penjualan produk (subtotal order) dari pesanan DELIVERED pada periode (berdasarkan deliveredAt).
 * - Penjualan Bersih = Omzet - Diskon - Retur/Refund.
 * - HPP = snapshot costPrice x qty dari order_items pesanan terealisasi.
 * - Laba Kotor = Penjualan Bersih - HPP.
 * - Laba Bersih = Laba Kotor - Biaya Operasional (expenses).
 * - Uang diterima = pembayaran berstatus PAID berdasarkan paidAt.
 * - Piutang = total pesanan terealisasi yang belum lunas.
 * Ongkir ditampilkan terpisah (deliveryIncome) dan tidak dihitung dalam omzet.
 */
export async function getFinanceSummary(from: Date, to: Date): Promise<FinanceSummary> {
  const [realized, expenses, paidGrouped, refundAgg, purchasesAgg, receivablesAgg, balances] = await Promise.all([
    prisma.order.findMany({
      where: { status: "DELIVERED", deliveredAt: { gte: from, lt: to } },
      select: {
        id: true, subtotal: true, discount: true, deliveryFee: true, total: true, deliveredAt: true,
        items: { select: { productId: true, productName: true, quantity: true, unitPrice: true, costPrice: true, subtotal: true } },
      },
    }),
    prisma.expense.findMany({
      where: { date: { gte: from, lt: to } },
      select: { date: true, amount: true, categoryId: true, category: { select: { name: true } } },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { status: "PAID", paidAt: { gte: from, lt: to } },
      _sum: { amount: true }, _count: { _all: true },
    }),
    prisma.payment.aggregate({ where: { status: "REFUNDED", updatedAt: { gte: from, lt: to } }, _sum: { amount: true } }),
    prisma.purchase.aggregate({ where: { purchaseDate: { gte: from, lt: to }, status: "RECEIVED" }, _sum: { total: true } }),
    prisma.order.aggregate({
      where: { status: "DELIVERED", deliveredAt: { gte: from, lt: to }, paymentStatus: { in: ["PENDING", "WAITING_VERIFICATION", "FAILED"] } },
      _sum: { total: true }, _count: { _all: true },
    }),
    prisma.inventoryBalance.findMany({
      include: { product: { select: { priceCost: true } }, ingredient: { select: { costPerUnit: true } } },
    }),
  ]);

  const dateKeys = dayRangeList(from, to);
  const dailyMap = new Map<string, DailyRow>();
  for (const key of dateKeys) {
    dailyMap.set(key, { date: key, label: formatDayShort(wibStartOfDay(key)), omzet: 0, discount: 0, refunds: 0, hpp: 0, expenses: 0, grossProfit: 0, netProfit: 0, orders: 0 });
  }

  let omzet = 0;
  let discount = 0;
  let deliveryIncome = 0;
  let hpp = 0;
  let itemsSold = 0;
  const productMap = new Map<string, ProductSalesRow>();

  for (const o of realized) {
    const orderSubtotal = toNum(o.subtotal);
    const orderDiscount = toNum(o.discount);
    const orderHpp = round2(o.items.reduce((acc, i) => acc + toNum(i.costPrice) * i.quantity, 0));
    omzet += orderSubtotal;
    discount += orderDiscount;
    hpp += orderHpp;
    deliveryIncome += toNum(o.deliveryFee);

    for (const item of o.items) {
      itemsSold += item.quantity;
      const key = item.productId || `name:${item.productName}`;
      const existing = productMap.get(key);
      const rev = toNum(item.subtotal);
      const cost = toNum(item.costPrice) * item.quantity;
      if (existing) {
        existing.quantity += item.quantity; existing.revenue += rev; existing.hpp += cost; existing.profit += rev - cost;
      } else {
        productMap.set(key, { productId: item.productId, productName: item.productName, quantity: item.quantity, revenue: rev, hpp: cost, profit: rev - cost });
      }
    }

    if (o.deliveredAt) {
      const key = ymdWIB(o.deliveredAt);
      const row = dailyMap.get(key);
      if (row) {
        row.omzet += orderSubtotal;
        row.discount += orderDiscount;
        row.hpp += orderHpp;
        row.orders += 1;
      }
    }
  }

  omzet = round2(omzet);
  discount = round2(discount);
  hpp = round2(hpp);
  const refunds = round2(toNum(refundAgg._sum.amount));
  const netSales = round2(omzet - discount - refunds);
  const grossProfit = round2(netSales - hpp);

  const expenseByCat = new Map<string, { categoryId: string; categoryName: string; amount: number }>();
  let expensesTotal = 0;
  for (const ex of expenses) {
    const amount = toNum(ex.amount);
    expensesTotal += amount;
    const cat = expenseByCat.get(ex.categoryId);
    if (cat) cat.amount += amount;
    else expenseByCat.set(ex.categoryId, { categoryId: ex.categoryId, categoryName: ex.category?.name || "Lain-lain", amount });
    const key = ymdWIB(ex.date);
    const row = dailyMap.get(key);
    if (row) row.expenses += amount;
  }
  expensesTotal = round2(expensesTotal);
  const netProfit = round2(grossProfit - expensesTotal);

  const daily = dateKeys.map((k) => {
    const row = dailyMap.get(k)!;
    row.omzet = round2(row.omzet);
    row.discount = round2(row.discount);
    row.hpp = round2(row.hpp);
    row.expenses = round2(row.expenses);
    row.grossProfit = round2(row.omzet - row.discount - row.hpp);
    row.netProfit = round2(row.grossProfit - row.expenses);
    return row;
  });

  let cashReceived = 0;
  const paymentDistribution = paidGrouped
    .map((g) => {
      const amount = round2(toNum(g._sum.amount));
      cashReceived += amount;
      return { method: g.method as PaymentMethod, amount, count: g._count._all };
    })
    .sort((a, b) => b.amount - a.amount);
  cashReceived = round2(cashReceived);

  let inventoryValue = 0;
  for (const b of balances) {
    const qty = toNum(b.quantity);
    const cost = b.product ? toNum(b.product.priceCost) : b.ingredient ? toNum(b.ingredient.costPerUnit) : 0;
    inventoryValue += qty * cost;
  }

  const topProducts = Array.from(productMap.values())
    .map((p) => ({ ...p, revenue: round2(p.revenue), hpp: round2(p.hpp), profit: round2(p.profit) }))
    .sort((a, b) => b.revenue - a.revenue);

  return {
    from: from.toISOString(), to: to.toISOString(),
    omzet, discount, refunds, netSales, hpp, grossProfit,
    grossMarginPct: netSales > 0 ? round2((grossProfit / netSales) * 100) : 0,
    expensesTotal, netProfit,
    netMarginPct: netSales > 0 ? round2((netProfit / netSales) * 100) : 0,
    deliveryIncome: round2(deliveryIncome),
    cashReceived,
    receivables: round2(toNum(receivablesAgg._sum.total)),
    receivableOrders: receivablesAgg._count._all,
    purchasesTotal: round2(toNum(purchasesAgg._sum.total)),
    inventoryValue: round2(inventoryValue),
    realizedOrderCount: realized.length,
    avgOrderValue: realized.length > 0 ? round2(omzet / realized.length) : 0,
    itemsSold,
    expensesByCategory: Array.from(expenseByCat.values())
      .map((e) => ({ ...e, amount: round2(e.amount) }))
      .sort((a, b) => b.amount - a.amount),
    paymentDistribution,
    topProducts,
    daily,
  };
}

export type ProfitLossRow = {
  period: string; label: string; omzet: number; discount: number; refunds: number;
  netSales: number; hpp: number; grossProfit: number; expenses: number; netProfit: number; orders: number;
};

export async function getProfitLoss(from: Date, to: Date, groupBy: "day" | "week" | "month" = "day") {
  const summary = await getFinanceSummary(from, to);
  const groups = new Map<string, ProfitLossRow>();

  for (const d of summary.daily) {
    const dayDate = wibStartOfDay(d.date);
    let key: string;
    let label: string;
    if (groupBy === "week") {
      const ws = startOfWeekWIB(dayDate);
      key = ymdWIB(ws);
      label = `Minggu ${formatDayShort(ws)}`;
    } else if (groupBy === "month") {
      key = d.date.slice(0, 7);
      label = formatMonthShort(dayDate);
    } else {
      key = d.date;
      label = d.label;
    }
    const cur = groups.get(key);
    const netSales = round2(d.omzet - d.discount - d.refunds);
    if (cur) {
      cur.omzet += d.omzet; cur.discount += d.discount; cur.refunds += d.refunds; cur.hpp += d.hpp;
      cur.expenses += d.expenses; cur.orders += d.orders;
    } else {
      groups.set(key, {
        period: key, label, omzet: d.omzet, discount: d.discount, refunds: d.refunds, netSales,
        hpp: d.hpp, grossProfit: round2(d.omzet - d.discount - d.refunds - d.hpp), expenses: d.expenses,
        netProfit: 0, orders: d.orders,
      });
    }
  }

  const rows = Array.from(groups.values()).map((r) => {
    r.omzet = round2(r.omzet); r.discount = round2(r.discount); r.refunds = round2(r.refunds);
    r.netSales = round2(r.omzet - r.discount - r.refunds);
    r.hpp = round2(r.hpp); r.expenses = round2(r.expenses);
    r.grossProfit = round2(r.netSales - r.hpp);
    r.netProfit = round2(r.grossProfit - r.expenses);
    return r;
  });

  // Refund yang tidak terikat tanggal pesanan terealisasi (mis. refund pesanan lama) ditambahkan ke total summary saja.
  return {
    summary,
    groupBy,
    rows,
    expenseLines: summary.expensesByCategory,
    totals: {
      omzet: summary.omzet, discount: summary.discount, refunds: summary.refunds, netSales: summary.netSales,
      hpp: summary.hpp, grossProfit: summary.grossProfit, expenses: summary.expensesTotal,
      netProfit: summary.netProfit, orders: summary.realizedOrderCount,
    },
  };
}

export type ProfitLossReport = Awaited<ReturnType<typeof getProfitLoss>>;

function sumBy<T>(rows: T[], pick: (row: T) => number): number {
  return round2(rows.reduce((acc, r) => acc + pick(r), 0));
}

export async function getDashboardData() {
  const now = new Date();
  const today = todayRangeWIB(now);
  const month = monthRangeWIB(now);
  const weekStart = startOfWeekWIB(now);
  const yesterdayStart = addDays(today.from, -1);

  const [
    todayS, yesterdayS, monthS, last7S, last30S, last8WeeksS, last12MonthsS,
    statusGroups, inventory, recentOrders, ordersCreatedToday,
  ] = await Promise.all([
    getFinanceSummary(today.from, today.to),
    getFinanceSummary(yesterdayStart, today.from),
    getFinanceSummary(month.from, month.to),
    getFinanceSummary(addDays(today.from, -6), today.to),
    getFinanceSummary(addDays(today.from, -29), today.to),
    getFinanceSummary(addDays(weekStart, -49), addDays(weekStart, 7)),
    getFinanceSummary(addMonths(month.from, -11), month.to),
    prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
    getInventoryOverview(),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" }, take: 6,
      select: {
        id: true, orderNumber: true, customerName: true, status: true, source: true, total: true,
        createdAt: true, paymentStatus: true, payment: { select: { method: true, status: true } },
        items: { select: { productName: true, quantity: true } },
      },
    }),
    prisma.order.count({ where: { createdAt: { gte: today.from, lt: today.to } } }),
  ]);

  const statusCount = (s: OrderStatus) => statusGroups.find((g) => g.status === s)?._count._all ?? 0;

  const bucketWeeks = new Map<string, { label: string; revenue: number; profit: number; orders: number }>();
  for (const d of last8WeeksS.daily) {
    const ws = startOfWeekWIB(wibStartOfDay(d.date));
    const key = ymdWIB(ws);
    const cur = bucketWeeks.get(key) || { label: formatDayShort(ws), revenue: 0, profit: 0, orders: 0 };
    cur.revenue += d.omzet; cur.profit += d.netProfit; cur.orders += d.orders;
    bucketWeeks.set(key, cur);
  }
  const weekly = Array.from(bucketWeeks.entries()).sort(([a], [b]) => a.localeCompare(b)).slice(-8).map(([, v]) => ({
    label: v.label, revenue: round2(v.revenue), profit: round2(v.profit), orders: v.orders,
  }));

  const bucketMonths = new Map<string, { label: string; revenue: number; profit: number; expense: number; orders: number; sortKey: string }>();
  for (const d of last12MonthsS.daily) {
    const key = d.date.slice(0, 7);
    const cur = bucketMonths.get(key) || {
      label: formatMonthShort(wibStartOfDay(`${key}-01`)), revenue: 0, profit: 0, expense: 0, orders: 0, sortKey: key,
    };
    cur.revenue += d.omzet; cur.profit += d.netProfit; cur.expense += d.expenses; cur.orders += d.orders;
    bucketMonths.set(key, cur);
  }
  const monthly = Array.from(bucketMonths.values()).sort((a, b) => a.sortKey.localeCompare(b.sortKey)).slice(-12).map((v) => ({
    label: v.label, revenue: round2(v.revenue), profit: round2(v.profit), expense: round2(v.expense), orders: v.orders,
  }));

  const growth = (cur: number, prev: number): number | null => {
    if (prev <= 0) return cur > 0 ? 100 : null;
    return round2(((cur - prev) / prev) * 100);
  };

  const lowStockCount = inventory.lowStock.length;

  return {
    today: today.ymd,
    kpi: {
      omzetToday: todayS.omzet,
      omzetMonth: monthS.omzet,
      ordersToday: ordersCreatedToday,
      ordersDeliveredToday: todayS.realizedOrderCount,
      newOrders: statusCount("PENDING"),
      processing: statusCount("CONFIRMED") + statusCount("PREPARING"),
      ready: statusCount("READY"),
      outForDelivery: statusCount("OUT_FOR_DELIVERY"),
      totalOrders: statusGroups.reduce((acc, g) => acc + g._count._all, 0),
      totalCostToday: round2(todayS.hpp + todayS.expensesTotal),
      grossProfitToday: todayS.grossProfit,
      netProfitToday: todayS.netProfit,
      netProfitMonth: monthS.netProfit,
      lowStockCount,
      todayGrowth: growth(todayS.omzet, yesterdayS.omzet),
      orderGrowth: growth(ordersCreatedToday, yesterdayS.realizedOrderCount > 0 ? yesterdayS.realizedOrderCount : 0),
      profitGrowth: growth(todayS.netProfit, yesterdayS.netProfit),
    },
    statusBreakdown: statusGroups.map((g) => ({ status: g.status as OrderStatus, count: g._count._all })),
    charts: {
      daily: last7S.daily.map((d) => ({ label: d.label, date: d.date, revenue: d.omzet, profit: d.netProfit, hpp: d.hpp, orders: d.orders })),
      weekly,
      monthly,
      paymentDistribution: last30S.paymentDistribution,
      topProducts: last30S.topProducts.slice(0, 5),
    },
    recentOrders: recentOrders.map((o) => ({
      id: o.id, orderNumber: o.orderNumber, customerName: o.customerName, status: o.status, source: o.source,
      total: toNum(o.total), createdAt: o.createdAt.toISOString(), paymentStatus: o.paymentStatus,
      paymentMethod: o.payment?.method ?? null, itemCount: o.items.reduce((acc, i) => acc + i.quantity, 0),
      firstItem: o.items[0]?.productName ?? "",
    })),
    topProducts30d: last30S.topProducts.slice(0, 8),
    last30: {
      omzet: last30S.omzet, netProfit: last30S.netProfit, orders: last30S.realizedOrderCount,
      receivableOrders: last30S.receivableOrders, receivables: last30S.receivables,
    },
    month: {
      omzet: monthS.omzet, netProfit: monthS.netProfit, expenses: monthS.expensesTotal, hpp: monthS.hpp,
    },
    generatedAt: now.toISOString(),
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboardData>>;

export function rangeFromDays(days: number, now: Date = new Date()): { from: Date; to: Date } {
  const today = todayRangeWIB(now);
  return { from: addDays(today.from, -(days - 1)), to: today.to };
}

export { DAY_MS };
