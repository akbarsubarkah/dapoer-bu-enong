import { prisma } from "./prisma";
import { getFinanceSummary, getProfitLoss } from "./finance";
import { getInventoryOverview, stockItemKey } from "./stock-service";
import { round2, toNum, ymdWIB } from "./format";
import type { ExportTable } from "./export";

export async function getSalesReport(from: Date, to: Date) {
  const pl = await getProfitLoss(from, to, "day");
  return {
    from: from.toISOString(), to: to.toISOString(),
    rows: pl.rows.map((r) => ({
      date: r.period, orders: r.orders, omzet: r.omzet, discount: r.discount, refunds: r.refunds,
      netSales: r.netSales, hpp: r.hpp, grossProfit: r.grossProfit, expenses: r.expenses, netProfit: r.netProfit,
    })),
    totals: pl.totals,
    summary: pl.summary,
  };
}

export type SalesReport = Awaited<ReturnType<typeof getSalesReport>>;

export async function getProductsReport(from: Date, to: Date) {
  const s = await getFinanceSummary(from, to);
  const rows = s.topProducts.map((p) => ({
    ...p,
    marginPct: p.revenue > 0 ? round2((p.profit / p.revenue) * 100) : 0,
  }));
  return {
    from: from.toISOString(), to: to.toISOString(),
    rows,
    totals: {
      quantity: rows.reduce((a, r) => a + r.quantity, 0),
      revenue: round2(rows.reduce((a, r) => a + r.revenue, 0)),
      hpp: round2(rows.reduce((a, r) => a + r.hpp, 0)),
      profit: round2(rows.reduce((a, r) => a + r.profit, 0)),
    },
  };
}
export type ProductsReport = Awaited<ReturnType<typeof getProductsReport>>;

export async function getInventoryReport(from: Date, to: Date) {
  const overview = await getInventoryOverview();
  const movements = await prisma.stockMovement.findMany({
    where: { createdAt: { gte: from, lt: to } },
    select: { itemType: true, productId: true, ingredientId: true, movementType: true, quantity: true },
  });

  type MvAgg = { inQty: number; outQty: number; soldQty: number };
  const mvMap = new Map<string, MvAgg>();
  for (const m of movements) {
    const key = m.itemType === "PRODUCT" ? `P:${m.productId}` : `I:${m.ingredientId}`;
    const cur = mvMap.get(key) || { inQty: 0, outQty: 0, soldQty: 0 };
    const qty = toNum(m.quantity);
    if (m.movementType === "SALE") cur.soldQty += Math.abs(qty);
    if (qty > 0) cur.inQty += qty; else cur.outQty += Math.abs(qty);
    mvMap.set(key, cur);
  }

  const rows = [...overview.products, ...overview.ingredients].map((r) => {
    const mv = mvMap.get(r.key) || { inQty: 0, outQty: 0, soldQty: 0 };
    return {
      itemType: r.itemType, name: r.name, sku: r.sku || "-", category: r.categoryName || "Bahan Baku",
      unit: r.unit, quantity: r.quantity, minStock: r.minStock, costPerUnit: r.costPerUnit, value: r.value,
      status: r.status === "OK" ? "Aman" : r.status === "LOW" ? "Menipis" : "Habis",
      inQty: round2(mv.inQty), outQty: round2(mv.outQty), soldQty: round2(mv.soldQty),
    };
  });

  return {
    from: from.toISOString(), to: to.toISOString(),
    rows,
    totals: {
      itemCount: rows.length,
      totalValue: overview.totalValue,
      lowStockCount: overview.lowStock.length,
      totalSoldQty: round2(rows.reduce((a, r) => a + r.soldQty, 0)),
    },
  };
}
export type InventoryReport = Awaited<ReturnType<typeof getInventoryReport>>;

export async function getPaymentsReport(from: Date, to: Date) {
  const payments = await prisma.payment.findMany({
    where: { createdAt: { gte: from, lt: to } },
    orderBy: { createdAt: "desc" },
    include: { order: { select: { orderNumber: true, customerName: true, status: true, source: true } } },
  });

  const rows = payments.map((p) => ({
    paymentNumber: p.paymentNumber, orderNumber: p.order.orderNumber, customerName: p.order.customerName,
    createdAt: p.createdAt.toISOString(), method: p.method, status: p.status, amount: toNum(p.amount),
    paidAt: p.paidAt ? p.paidAt.toISOString() : "", verifiedBy: p.verifiedByName || "",
    source: p.order.source, orderStatus: p.order.status,
  }));

  const byStatus: Record<string, number> = {};
  const byMethod: Record<string, number> = {};
  for (const p of payments) {
    byStatus[p.status] = round2((byStatus[p.status] || 0) + toNum(p.amount));
    byMethod[p.method] = round2((byMethod[p.method] || 0) + toNum(p.amount));
  }

  return {
    from: from.toISOString(), to: to.toISOString(),
    rows,
    totals: {
      count: rows.length,
      amount: round2(rows.reduce((a, r) => a + r.amount, 0)),
      paidAmount: round2(rows.filter((r) => r.status === "PAID").reduce((a, r) => a + r.amount, 0)),
      byStatus, byMethod,
    },
  };
}
export type PaymentsReport = Awaited<ReturnType<typeof getPaymentsReport>>;

// ── Tabel export (dipakai CSV / XLSX / PDF) ─────────────────────────

const rupiahText = (n: number) => "Rp " + new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(Math.round(n));

export function salesTable(rep: SalesReport): ExportTable {
  return {
    title: "Laporan Penjualan Harian",
    subtitle: `Periode ${rep.from.slice(0, 10)} s/d ${rep.to.slice(0, 10)}`,
    columns: [
      { key: "date", label: "Tanggal", width: 14 },
      { key: "orders", label: "Pesanan", align: "right" },
      { key: "omzet", label: "Omzet", align: "right" },
      { key: "discount", label: "Diskon", align: "right" },
      { key: "refunds", label: "Retur/Refund", align: "right" },
      { key: "netSales", label: "Penjualan Bersih", align: "right" },
      { key: "hpp", label: "HPP", align: "right" },
      { key: "grossProfit", label: "Laba Kotor", align: "right" },
      { key: "expenses", label: "Biaya", align: "right" },
      { key: "netProfit", label: "Laba Bersih", align: "right" },
    ],
    rows: rep.rows,
    summary: [
      { label: "Total Omzet", value: rupiahText(rep.totals.omzet) },
      { label: "Penjualan Bersih", value: rupiahText(rep.totals.netSales) },
      { label: "Total HPP", value: rupiahText(rep.totals.hpp) },
      { label: "Laba Kotor", value: rupiahText(rep.totals.grossProfit) },
      { label: "Biaya Operasional", value: rupiahText(rep.totals.expenses) },
      { label: "Laba Bersih", value: rupiahText(rep.totals.netProfit) },
    ],
    landscape: true,
  };
}

export function productsTable(rep: ProductsReport): ExportTable {
  return {
    title: "Laporan Penjualan per Produk",
    subtitle: `Periode ${rep.from.slice(0, 10)} s/d ${rep.to.slice(0, 10)}`,
    columns: [
      { key: "productName", label: "Produk", width: 26 },
      { key: "quantity", label: "Qty Terjual", align: "right" },
      { key: "revenue", label: "Pendapatan", align: "right" },
      { key: "hpp", label: "HPP", align: "right" },
      { key: "profit", label: "Laba Kotor", align: "right" },
      { key: "marginPct", label: "Margin (%)", align: "right" },
    ],
    rows: rep.rows,
    summary: [
      { label: "Total Qty", value: String(rep.totals.quantity) },
      { label: "Total Pendapatan", value: rupiahText(rep.totals.revenue) },
      { label: "Total HPP", value: rupiahText(rep.totals.hpp) },
      { label: "Total Laba Kotor", value: rupiahText(rep.totals.profit) },
    ],
  };
}

export function inventoryTable(rep: InventoryReport): ExportTable {
  return {
    title: "Laporan Persediaan",
    subtitle: `Periode pergerakan ${rep.from.slice(0, 10)} s/d ${rep.to.slice(0, 10)}`,
    columns: [
      { key: "itemType", label: "Tipe", width: 12 },
      { key: "name", label: "Nama Item", width: 24 },
      { key: "category", label: "Kategori", width: 16 },
      { key: "unit", label: "Satuan", width: 8 },
      { key: "quantity", label: "Stok", align: "right" },
      { key: "minStock", label: "Min", align: "right" },
      { key: "costPerUnit", label: "Harga/Unit", align: "right" },
      { key: "value", label: "Nilai", align: "right" },
      { key: "status", label: "Status", width: 10 },
      { key: "inQty", label: "Masuk", align: "right" },
      { key: "outQty", label: "Keluar", align: "right" },
      { key: "soldQty", label: "Terjual", align: "right" },
    ],
    rows: rep.rows,
    summary: [
      { label: "Jumlah Item", value: String(rep.totals.itemCount) },
      { label: "Nilai Persediaan", value: rupiahText(rep.totals.totalValue) },
      { label: "Stok Menipis/Habis", value: String(rep.totals.lowStockCount) },
    ],
    landscape: true,
  };
}

export function paymentsTable(rep: PaymentsReport): ExportTable {
  return {
    title: "Laporan Pembayaran",
    subtitle: `Periode ${rep.from.slice(0, 10)} s/d ${rep.to.slice(0, 10)}`,
    columns: [
      { key: "paymentNumber", label: "No. Pembayaran", width: 18 },
      { key: "orderNumber", label: "No. Pesanan", width: 18 },
      { key: "customerName", label: "Pelanggan", width: 18 },
      { key: "method", label: "Metode", width: 12 },
      { key: "status", label: "Status", width: 14 },
      { key: "source", label: "Sumber", width: 8 },
      { key: "amount", label: "Nominal", align: "right" },
    ],
    rows: rep.rows,
    summary: [
      { label: "Jumlah Transaksi", value: String(rep.totals.count) },
      { label: "Total Nominal", value: rupiahText(rep.totals.amount) },
      { label: "Sudah Lunas", value: rupiahText(rep.totals.paidAmount) },
    ],
    landscape: true,
  };
}

export async function profitLossTable(from: Date, to: Date, groupBy: "day" | "week" | "month" = "day"): Promise<ExportTable> {
  const pl = await getProfitLoss(from, to, groupBy);
  return {
    title: "Laporan Laba Rugi",
    subtitle: `Periode ${ymdWIB(from)} s/d ${ymdWIB(new Date(to.getTime() - 1))}`,
    columns: [
      { key: "label", label: "Periode", width: 16 },
      { key: "orders", label: "Pesanan", align: "right" },
      { key: "omzet", label: "Omzet", align: "right" },
      { key: "discount", label: "Diskon", align: "right" },
      { key: "refunds", label: "Retur", align: "right" },
      { key: "netSales", label: "Penjualan Bersih", align: "right" },
      { key: "hpp", label: "HPP", align: "right" },
      { key: "grossProfit", label: "Laba Kotor", align: "right" },
      { key: "expenses", label: "Biaya", align: "right" },
      { key: "netProfit", label: "Laba Bersih", align: "right" },
    ],
    rows: pl.rows,
    summary: [
      { label: "Omzet", value: rupiahText(pl.totals.omzet) },
      { label: "Diskon", value: rupiahText(pl.totals.discount) },
      { label: "Retur/Refund", value: rupiahText(pl.totals.refunds) },
      { label: "Penjualan Bersih", value: rupiahText(pl.totals.netSales) },
      { label: "HPP", value: rupiahText(pl.totals.hpp) },
      { label: "Laba Kotor", value: rupiahText(pl.totals.grossProfit) },
      { label: "Biaya Operasional", value: rupiahText(pl.totals.expenses) },
      { label: "Laba Bersih", value: rupiahText(pl.totals.netProfit) },
    ],
    landscape: true,
  };
}

export { stockItemKey };
