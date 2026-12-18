"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, ClipboardList, Package, PlusCircle, ReceiptText, RefreshCw, ShoppingCart, TrendingUp, Wallet,
} from "lucide-react";
import type { DashboardData } from "@/lib/finance";
import { apiFetch, errorMessage, formatApiDate } from "@/lib/client";
import { formatCompact, formatRupiah } from "@/lib/format";
import { ORDER_SOURCE_LABEL, ORDER_STATUS_META, PAYMENT_METHOD_SHORT } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { useRealtime } from "@/hooks/useRealtime";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { OrderSource, OrderStatus, PaymentMethod } from "@prisma/client";

const PAY_COLORS: Record<string, string> = { COD: "#ef8b2c", BANK_TRANSFER: "#7b232b", QRIS: "#4c8c4a", CASH: "#d9a441" };

function Growth({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) return <span className="text-[11px] text-ink-soft">—</span>;
  const up = value >= 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold", up ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700")}>
      {up ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
      {up ? "+" : ""}{value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%
    </span>
  );
}

export function DashboardView() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await apiFetch<DashboardData>("/api/v1/dashboard");
      setData(res);
      setError("");
    } catch (e) {
      if (!silent) { setError(errorMessage(e)); toast(errorMessage(e), "error"); }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useRealtime((evt) => {
    if (!["order.created", "order.updated", "payment.updated", "delivery.updated", "stock.low"].includes(evt.type)) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(true), 900);
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-28" />)}</div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton h-20" />)}</div>
        <div className="grid gap-4 lg:grid-cols-3"><div className="skeleton h-80 lg:col-span-2" /><div className="skeleton h-80" /></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        title="Gagal memuat dashboard" description={error || "Data tidak tersedia."}
        action={<button type="button" onClick={() => void load()} className="btn btn-maroon btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Coba Lagi</button>}
      />
    );
  }

  const { kpi, charts } = data;
  const kpiCards = [
    { label: "Omzet Hari Ini", value: formatRupiah(kpi.omzetToday), hint: <>Total biaya {formatRupiah(kpi.totalCostToday)} · laba kotor {formatRupiah(kpi.grossProfitToday)}</>, icon: Wallet, accent: "bg-maroon/10 text-maroon", growth: kpi.todayGrowth },
    { label: "Penjualan Bulan Ini", value: formatRupiah(kpi.omzetMonth), hint: <>Laba bersih bulan ini {formatRupiah(kpi.netProfitMonth)}</>, icon: TrendingUp, accent: "bg-emerald-100 text-emerald-700", growth: null },
    { label: "Laba Bersih Hari Ini", value: formatRupiah(kpi.netProfitToday), hint: <>Setelah HPP &amp; biaya operasional</>, icon: ReceiptText, accent: "bg-orange/15 text-orange-dark", growth: kpi.profitGrowth },
    { label: "Pesanan Hari Ini", value: String(kpi.ordersToday), hint: <>{kpi.ordersDeliveredToday} pesanan selesai hari ini</>, icon: ShoppingCart, accent: "bg-sky-100 text-sky-700", growth: kpi.orderGrowth },
  ];

  const statusStrip = [
    { label: "Pesanan Baru", value: kpi.newOrders, href: "/admin/orders?status=PENDING", tone: "border-amber-200 bg-amber-50 text-amber-800" },
    { label: "Diproses", value: kpi.processing, href: "/admin/orders?status=PREPARING", tone: "border-violet-200 bg-violet-50 text-violet-800" },
    { label: "Siap", value: kpi.ready, href: "/admin/orders?status=READY", tone: "border-teal-200 bg-teal-50 text-teal-800" },
    { label: "Dalam Pengiriman", value: kpi.outForDelivery, href: "/admin/orders?status=OUT_FOR_DELIVERY", tone: "border-orange-200 bg-orange-50 text-orange-800" },
    { label: "Selesai Hari Ini", value: kpi.ordersDeliveredToday, href: "/admin/orders?status=DELIVERED", tone: "border-emerald-200 bg-emerald-50 text-emerald-800" },
    { label: "Stok Menipis", value: kpi.lowStockCount, href: "/admin/inventory", tone: kpi.lowStockCount > 0 ? "border-rose-200 bg-rose-50 text-rose-800" : "border-line bg-white text-ink-soft" },
  ];

  const maxProductRevenue = Math.max(1, ...charts.topProducts.map((p) => p.revenue));

  return (
    <div className="space-y-5">
      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Dashboard</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Ringkasan operasional Dapoer Bu Enong — data realtime dari pesanan online dan dapur.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="btn btn-outline btn-sm" disabled={refreshing}>
            <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh
          </button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((c) => (
          <div key={c.label} className="card p-4.5" style={{ padding: "1.1rem" }}>
            <div className="flex items-start justify-between gap-2">
              <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl", c.accent)}><c.icon className="h-5 w-5" /></div>
              <Growth value={c.growth} />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">{c.label}</p>
            <p className="mt-0.5 font-display text-[26px] font-black leading-tight text-ink">{c.value}</p>
            <p className="mt-1 text-[11px] leading-snug text-ink-soft">{c.hint}</p>
          </div>
        ))}
      </div>

      {/* Status strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {statusStrip.map((s) => (
          <Link key={s.label} href={s.href} className={cn("rounded-2xl border px-3.5 py-3 transition hover:-translate-y-0.5 hover:shadow-sm", s.tone)}>
            <p className="text-[10.5px] font-bold uppercase tracking-wide opacity-75">{s.label}</p>
            <p className="mt-0.5 font-display text-2xl font-black">{s.value}</p>
          </Link>
        ))}
      </div>

      {/* Chart harian + pesanan terbaru */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-black text-ink">Grafik Penjualan (7 Hari Terakhir)</h2>
              <p className="text-[11px] text-ink-soft">Omzet dan laba bersih harian dari pesanan selesai.</p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold text-ink-soft">
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-maroon" /> Penjualan</span>
              <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-orange" /> Laba</span>
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={charts.daily} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradRev" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#7b232b" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="#7b232b" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="gradProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ef8b2c" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="#ef8b2c" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0e6da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#7a686b" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompact(Number(v))} tick={{ fontSize: 11, fill: "#7a686b" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(value) => formatRupiah(Number(value))} contentStyle={{ borderRadius: 12, borderColor: "#ecdfd0", fontSize: 12 }} />
                <Area type="monotone" dataKey="revenue" name="Penjualan" stroke="#7b232b" strokeWidth={2.4} fill="url(#gradRev)" />
                <Area type="monotone" dataKey="profit" name="Laba" stroke="#ef8b2c" strokeWidth={2.2} fill="url(#gradProfit)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg font-black text-ink">Pesanan Terbaru</h2>
            <Link href="/admin/orders" className="text-xs font-semibold text-orange-dark hover:underline">Lihat Semua →</Link>
          </div>
          {data.recentOrders.length === 0 ? (
            <p className="mt-6 text-sm text-ink-soft">Belum ada pesanan.</p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {data.recentOrders.map((o) => {
                const meta = ORDER_STATUS_META[o.status as OrderStatus];
                return (
                  <li key={o.id}>
                    <Link href={`/admin/orders/${o.id}`} className="flex items-center gap-3 rounded-xl border border-transparent px-2 py-2 transition hover:border-line hover:bg-cream/50">
                      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[10px] font-bold", o.source === "POS" ? "bg-gold/20 text-[#8a5b10]" : "bg-maroon/10 text-maroon")}>
                        {o.source === "POS" ? "POS" : "WEB"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-ink">{o.orderNumber}</p>
                        <p className="truncate text-[11px] text-ink-soft">{o.customerName} · {o.itemCount} item · {formatRupiah(o.total)}</p>
                        <p className="text-[10px] text-ink-soft/80">{formatApiDate(o.createdAt)}</p>
                      </div>
                      <Badge tone={meta.tone}>{meta.short}</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Chart mingguan & bulanan */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-display text-lg font-black text-ink">Penjualan Mingguan (8 Minggu)</h2>
          <p className="text-[11px] text-ink-soft">Omzet dan laba bersih per minggu (Senin–Minggu).</p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.weekly} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0e6da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#7a686b" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompact(Number(v))} tick={{ fontSize: 11, fill: "#7a686b" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(value) => formatRupiah(Number(value))} contentStyle={{ borderRadius: 12, borderColor: "#ecdfd0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Penjualan" fill="#7b232b" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="profit" name="Laba" fill="#ef8b2c" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="font-display text-lg font-black text-ink">Pendapatan vs Pengeluaran (12 Bulan)</h2>
          <p className="text-[11px] text-ink-soft">Perbandingan omzet dengan biaya operasional bulanan.</p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={charts.monthly} margin={{ top: 5, right: 8, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0e6da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10.5, fill: "#7a686b" }} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={(v) => formatCompact(Number(v))} tick={{ fontSize: 11, fill: "#7a686b" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(value) => formatRupiah(Number(value))} contentStyle={{ borderRadius: 12, borderColor: "#ecdfd0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="revenue" name="Pendapatan" fill="#7b232b" radius={[6, 6, 0, 0]} maxBarSize={18} />
                <Bar dataKey="expense" name="Pengeluaran" fill="#ef8b2c" radius={[6, 6, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Distribusi pembayaran + produk terlaris */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="font-display text-lg font-black text-ink">Distribusi Pembayaran</h2>
          <p className="text-[11px] text-ink-soft">Pembayaran lunas 30 hari terakhir.</p>
          {charts.paymentDistribution.length === 0 ? (
            <p className="mt-8 text-center text-sm text-ink-soft">Belum ada pembayaran lunas.</p>
          ) : (
            <>
              <div className="mt-3 h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={charts.paymentDistribution} dataKey="amount" nameKey="method" innerRadius={46} outerRadius={76} paddingAngle={3}>
                      {charts.paymentDistribution.map((entry) => (
                        <Cell key={entry.method} fill={PAY_COLORS[entry.method] || "#a8a29e"} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value, name) => [formatRupiah(Number(value)), PAYMENT_METHOD_SHORT[name as PaymentMethod] || String(name)]} contentStyle={{ borderRadius: 12, borderColor: "#ecdfd0", fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-2 space-y-1.5 text-xs">
                {charts.paymentDistribution.map((p) => (
                  <li key={p.method} className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-ink-soft"><span className="h-2 w-2 rounded-full" style={{ background: PAY_COLORS[p.method] || "#a8a29e" }} /> {PAYMENT_METHOD_SHORT[p.method as PaymentMethod] || p.method} ({p.count}×)</span>
                    <span className="font-semibold text-ink">{formatRupiah(p.amount)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-black text-ink">Produk Terlaris (30 Hari)</h2>
              <p className="text-[11px] text-ink-soft">Berdasarkan pendapatan dari pesanan selesai.</p>
            </div>
            <Link href="/admin/reports?type=products" className="btn btn-outline btn-sm">Laporan Produk</Link>
          </div>
          {charts.topProducts.length === 0 ? (
            <p className="mt-6 text-sm text-ink-soft">Belum ada penjualan tercatat.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {charts.topProducts.map((p, idx) => (
                <li key={`${p.productId}-${p.productName}`}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cream font-display text-[11px] font-black text-maroon">{idx + 1}</span>
                      <span className="truncate font-semibold text-ink">{p.productName}</span>
                    </span>
                    <span className="shrink-0 text-ink-soft">{p.quantity}× · <strong className="text-ink">{formatRupiah(p.revenue)}</strong></span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-cream">
                    <div className="h-full rounded-full bg-gradient-to-r from-maroon to-orange" style={{ width: `${Math.max(4, (p.revenue / maxProductRevenue) * 100)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Quick actions */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { href: "/admin/finance", label: "Keuangan", desc: "Pantau pemasukan & kas", icon: Wallet },
          { href: "/admin/orders?status=PENDING", label: "Konfirmasi Pesanan", desc: `${kpi.newOrders} pesanan menunggu`, icon: ClipboardList },
          { href: "/admin/products", label: "Kelola Produk", desc: "Tambah atau ubah menu", icon: Package },
        ].map((q) => (
          <Link key={q.href + q.label} href={q.href} className="card flex items-center gap-3 p-4 transition hover:-translate-y-0.5 hover:shadow-md">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cream text-maroon"><q.icon className="h-5 w-5" /></span>
            <span>
              <span className="block text-sm font-bold text-ink">{q.label}</span>
              <span className="block text-[11px] text-ink-soft">{q.desc}</span>
            </span>
          </Link>
        ))}
      </div>

      {kpi.lowStockCount > 0 ? (
        <Link href="/admin/inventory" className="flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 transition hover:bg-rose-100">
          <AlertTriangle className="h-4 w-4 shrink-0" /> <span><strong>{kpi.lowStockCount} item</strong> stoknya menipis atau habis. Klik untuk membuka halaman persediaan.</span>
        </Link>
      ) : null}
    </div>
  );
}
