"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { apiFetch, errorMessage, formatApiDate, monthStartYmd, ymdTodayWIB } from "@/lib/client";
import { formatNumber, formatRupiah } from "@/lib/format";
import { Badge, EmptyState, StatCard } from "@/components/ui/primitives";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, TableSkeleton } from "./shared";
import { cn } from "@/lib/cn";

type ReportType = "sales" | "products" | "inventory" | "payments";
type Col = { key: string; label: string; align?: "left" | "right"; kind?: "money" | "number" | "date" };

const TABS: { id: ReportType; label: string; desc: string }[] = [
  { id: "sales", label: "Penjualan", desc: "Omzet, HPP, laba, dan biaya per hari" },
  { id: "products", label: "Produk", desc: "Performa penjualan tiap produk" },
  { id: "inventory", label: "Persediaan", desc: "Stok, nilai, dan pergerakan barang" },
  { id: "payments", label: "Pembayaran", desc: "Transaksi pembayaran dan statusnya" },
];

const COLUMNS: Record<ReportType, Col[]> = {
  sales: [
    { key: "date", label: "Tanggal", kind: "date" }, { key: "orders", label: "Pesanan", align: "right", kind: "number" },
    { key: "omzet", label: "Omzet", align: "right", kind: "money" }, { key: "discount", label: "Diskon", align: "right", kind: "money" },
    { key: "refunds", label: "Retur", align: "right", kind: "money" }, { key: "netSales", label: "Penjualan Bersih", align: "right", kind: "money" },
    { key: "hpp", label: "HPP", align: "right", kind: "money" }, { key: "grossProfit", label: "Laba Kotor", align: "right", kind: "money" },
    { key: "expenses", label: "Biaya", align: "right", kind: "money" }, { key: "netProfit", label: "Laba Bersih", align: "right", kind: "money" },
  ],
  products: [
    { key: "productName", label: "Produk" }, { key: "quantity", label: "Qty Terjual", align: "right", kind: "number" },
    { key: "revenue", label: "Pendapatan", align: "right", kind: "money" }, { key: "hpp", label: "HPP", align: "right", kind: "money" },
    { key: "profit", label: "Laba Kotor", align: "right", kind: "money" }, { key: "marginPct", label: "Margin %", align: "right", kind: "number" },
  ],
  inventory: [
    { key: "name", label: "Nama Item" }, { key: "category", label: "Kategori" }, { key: "unit", label: "Satuan" },
    { key: "quantity", label: "Stok", align: "right", kind: "number" }, { key: "minStock", label: "Min.", align: "right", kind: "number" },
    { key: "costPerUnit", label: "Harga/Unit", align: "right", kind: "money" }, { key: "value", label: "Nilai", align: "right", kind: "money" },
    { key: "status", label: "Status" }, { key: "inQty", label: "Masuk", align: "right", kind: "number" },
    { key: "outQty", label: "Keluar", align: "right", kind: "number" }, { key: "soldQty", label: "Terjual", align: "right", kind: "number" },
  ],
  payments: [
    { key: "paymentNumber", label: "No. Pembayaran" }, { key: "orderNumber", label: "No. Pesanan" }, { key: "customerName", label: "Pelanggan" },
    { key: "createdAt", label: "Tanggal", kind: "date" }, { key: "method", label: "Metode" }, { key: "status", label: "Status" },
    { key: "amount", label: "Nominal", align: "right", kind: "money" }, { key: "source", label: "Sumber" },
  ],
};

function renderCell(value: unknown, col: Col): string {
  if (value === null || value === undefined || value === "") return "-";
  if (col.kind === "money") return formatRupiah(Number(value));
  if (col.kind === "number") return formatNumber(Number(value), 2);
  if (col.kind === "date") return formatApiDate(String(value));
  return String(value);
}

export function ReportsView({ initialType = "sales" }: { initialType?: string }) {
  const startType = (TABS.find((t) => t.id === initialType)?.id || "sales") as ReportType;
  const [type, setType] = useState<ReportType>(startType);
  const [from, setFrom] = useState(monthStartYmd());
  const [to, setTo] = useState(ymdTodayWIB());
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const res = await apiFetch<Record<string, unknown>>(`/api/v1/reports/${type}?from=${from}&to=${to}`);
      setData(res);
      setError("");
    } catch (e) { setError(errorMessage(e)); toast(errorMessage(e), "error"); } finally { setLoading(false); setRefreshing(false); }
  }, [type, from, to]);

  useEffect(() => { setData(null); void load(); }, [load]);

  const rows = (data?.rows as Record<string, unknown>[] | undefined) || [];
  const totals = (data?.totals as Record<string, unknown> | undefined) || {};
  const cols = COLUMNS[type];
  const activeTab = TABS.find((t) => t.id === type)!;

  const summaryCards = (() => {
    if (type === "sales") return [
      { label: "Omzet", value: formatRupiah(Number(totals.omzet || 0)) },
      { label: "Penjualan Bersih", value: formatRupiah(Number(totals.netSales || 0)) },
      { label: "HPP", value: formatRupiah(Number(totals.hpp || 0)) },
      { label: "Laba Kotor", value: formatRupiah(Number(totals.grossProfit || 0)) },
      { label: "Biaya", value: formatRupiah(Number(totals.expenses || 0)) },
      { label: "Laba Bersih", value: formatRupiah(Number(totals.netProfit || 0)) },
    ];
    if (type === "products") return [
      { label: "Qty Terjual", value: formatNumber(Number(totals.quantity || 0), 0) },
      { label: "Pendapatan", value: formatRupiah(Number(totals.revenue || 0)) },
      { label: "HPP", value: formatRupiah(Number(totals.hpp || 0)) },
      { label: "Laba Kotor", value: formatRupiah(Number(totals.profit || 0)) },
    ];
    if (type === "inventory") return [
      { label: "Jumlah Item", value: String(totals.itemCount || 0) },
      { label: "Nilai Persediaan", value: formatRupiah(Number(totals.totalValue || 0)) },
      { label: "Stok Menipis/Habis", value: String(totals.lowStockCount || 0) },
      { label: "Total Qty Terjual", value: formatNumber(Number(totals.totalSoldQty || 0), 2) },
    ];
    return [
      { label: "Jumlah Transaksi", value: String(totals.count || 0) },
      { label: "Total Nominal", value: formatRupiah(Number(totals.amount || 0)) },
      { label: "Sudah Lunas", value: formatRupiah(Number(totals.paidAmount || 0)) },
    ];
  })();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Laporan</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Laporan penjualan, produk, persediaan, dan pembayaran — siap diekspor ke PDF, Excel, atau CSV.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load(true)} className="btn btn-outline btn-sm"><RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh</button>
          {(["pdf", "xlsx", "csv"] as const).map((fmt) => (
            <a key={fmt} href={`/api/v1/reports/export?type=${type}&format=${fmt}&from=${from}&to=${to}`} className="btn btn-outline btn-sm">
              {fmt === "pdf" ? <FileText className="h-3.5 w-3.5" /> : fmt === "xlsx" ? <FileSpreadsheet className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />} {fmt === "xlsx" ? "Excel" : fmt.toUpperCase()}
            </a>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {TABS.map((t) => (
          <button
            key={t.id} type="button" onClick={() => setType(t.id)}
            className={cn("rounded-2xl border px-4 py-3 text-left transition", type === t.id ? "border-maroon bg-maroon text-white shadow-md" : "border-line bg-white hover:border-orange/50 hover:bg-cream/50")}
          >
            <p className={cn("font-display text-base font-black", type === t.id ? "text-white" : "text-ink")}>{t.label}</p>
            <p className={cn("mt-0.5 text-[11px]", type === t.id ? "text-white/70" : "text-ink-soft")}>{t.desc}</p>
          </button>
        ))}
      </div>

      <div className="card mt-4 flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label !mb-1 text-[11px]">Dari tanggal</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="field !w-auto !py-1.5 text-[13px]" />
        </div>
        <div>
          <label className="label !mb-1 text-[11px]">Sampai tanggal</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="field !w-auto !py-1.5 text-[13px]" />
        </div>
        <span className="ml-auto badge border-line bg-cream text-ink-soft">Laporan {activeTab.label} · {from} s/d {to}</span>
      </div>

      {data ? (
        <div className={cn("mt-4 grid gap-3 sm:grid-cols-2", summaryCards.length >= 6 ? "xl:grid-cols-6" : summaryCards.length === 4 ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
          {summaryCards.map((c) => <StatCard key={c.label} label={c.label} value={c.value} accent={c.label.includes("Laba Bersih") ? "green" : "maroon"} />)}
        </div>
      ) : null}

      <div className="mt-4">
        {loading ? <TableSkeleton rows={6} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState title="Tidak ada data pada periode ini" description="Ubah rentang tanggal untuk melihat data laporan lainnya." />
        ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead className="border-b border-line bg-cream/50 text-[10.5px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    {cols.map((c) => (
                      <th key={c.key} className={cn("whitespace-nowrap px-4 py-3 font-semibold", c.align === "right" ? "text-right" : "text-left")}>{c.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((row, idx) => (
                    <tr key={idx} className="transition hover:bg-cream/25">
                      {cols.map((c) => (
                        <td key={c.key} className={cn("whitespace-nowrap px-4 py-2.5", c.align === "right" ? "text-right" : "text-left", c.key === "status" ? "" : "text-ink")}>
                          {c.key === "status" ? (
                            <Badge tone={String(row[c.key]) === "Aman" ? "green" : String(row[c.key]) === "Menipis" ? "orange" : "red"}>{String(row[c.key])}</Badge>
                          ) : c.key === "status" ? null : (
                            <span className={cn(c.kind === "money" || c.kind === "number" ? "font-semibold" : "", ["date", "category", "unit", "method", "source"].includes(c.key) ? "text-ink-soft" : "")}>
                              {renderCell(row[c.key], c)}
                            </span>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-line bg-cream/30 px-4 py-2.5 text-[11px] text-ink-soft">{rows.length} baris data · gunakan tombol ekspor di kanan atas untuk mengunduh laporan.</div>
          </div>
        )}
      </div>
    </div>
  );
}
