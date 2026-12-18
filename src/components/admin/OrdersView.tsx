"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, RefreshCw, Search } from "lucide-react";
import type { PaymentStatus, Prisma } from "@prisma/client";
import { apiRequest, errorMessage, formatApiDate } from "@/lib/client";
import { formatRupiah } from "@/lib/format";
import { FULFILLMENT_LABEL, ORDER_STATUS_META, ORDER_STATUSES, PAYMENT_METHOD_SHORT, PAYMENT_STATUS_META } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { ErrorPanel, Pagination, TableSkeleton } from "./shared";
import { useRealtime } from "@/hooks/useRealtime";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";

type OrderRow = {
  id: string; orderNumber: string; source: "ONLINE" | "POS"; fulfillment: "DELIVERY" | "PICKUP";
  status: keyof typeof ORDER_STATUS_META; paymentStatus: PaymentStatus; customerName: string; customerPhone: string;
  total: number; createdAt: string; items: { id: string; productName: string; quantity: number; variantName: string | null }[];
  payment: { method: "COD" | "BANK_TRANSFER" | "QRIS" | "CASH"; status: PaymentStatus } | null;
  delivery: { status: string; courierName: string | null } | null;
};

const PAYMENT_STATUSES: PaymentStatus[] = ["PENDING", "WAITING_VERIFICATION", "PAID", "FAILED", "REFUNDED"];

export function OrdersView({ initialStatus = "" }: { initialStatus?: string }) {
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(initialStatus);
  const [paymentStatus, setPaymentStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { setDebouncedSearch(search); setPage(1); }, 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (debouncedSearch.trim()) qs.set("search", debouncedSearch.trim());
      if (status) qs.set("status", status);
      if (paymentStatus) qs.set("paymentStatus", paymentStatus);
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      qs.set("page", String(page));
      qs.set("limit", "20");
      const res = await apiRequest<OrderRow[]>(`/api/v1/orders?${qs.toString()}`);
      setRows(res.data);
      setMeta((res.meta as typeof meta) || { total: 0, page: 1, limit: 20, totalPages: 1 });
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, status, paymentStatus, from, to, page]);

  useEffect(() => { void load(); }, [load, refreshTick]);

  useRealtime((evt) => {
    if (["order.created", "order.updated", "payment.updated", "delivery.updated"].includes(evt.type)) setRefreshTick((t) => t + 1);
  });

  const resetFilters = () => { setSearch(""); setStatus(""); setPaymentStatus(""); setFrom(""); setTo(""); setPage(1); };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Pesanan &amp; Pengiriman</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Kelola pesanan online, verifikasi pembayaran, dan pengiriman kurir dalam satu tempat.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setRefreshTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
        </div>
      </div>

      <div className="card mt-5 p-4">
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-5">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari no. pesanan, nama, atau WhatsApp..." className="field !py-2 !pl-9 text-[13px]" />
          </div>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="field !py-2 text-[13px]" aria-label="Filter status">
            <option value="">Semua Status</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_META[s].label}</option>)}
          </select>
          <select value={paymentStatus} onChange={(e) => { setPaymentStatus(e.target.value); setPage(1); }} className="field !py-2 text-[13px]" aria-label="Filter pembayaran">
            <option value="">Semua Pembayaran</option>
            {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{PAYMENT_STATUS_META[s].label}</option>)}
          </select>
          <div className="flex gap-1.5">
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="field !py-2 text-[12px]" aria-label="Dari tanggal" />
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="field !py-2 text-[12px]" aria-label="Sampai tanggal" />
          </div>
        </div>
        {(search || status || paymentStatus || from || to) ? (
          <button type="button" onClick={resetFilters} className="mt-2.5 text-xs font-semibold text-orange-dark hover:underline">Reset semua filter</button>
        ) : null}
      </div>

      <div className="mt-4">
        {loading ? <TableSkeleton rows={6} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState title="Tidak ada pesanan" description="Belum ada pesanan yang cocok dengan filter saat ini." action={<button type="button" onClick={resetFilters} className="btn btn-outline btn-sm">Reset Filter</button>} />
        ) : (
          <>
            {/* Desktop table */}
            <div className="card hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Pesanan</th>
                    <th className="px-4 py-3 font-semibold">Pelanggan</th>
                    <th className="px-4 py-3 font-semibold">Item</th>
                    <th className="px-4 py-3 text-right font-semibold">Total</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Pembayaran</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((o) => {
                    const sm = ORDER_STATUS_META[o.status];
                    const pm = PAYMENT_STATUS_META[o.paymentStatus];
                    return (
                      <tr key={o.id} className="align-top transition hover:bg-cream/30">
                        <td className="px-4 py-3">
                          <Link href={`/admin/orders/${o.id}`} className="font-mono text-xs font-bold text-maroon hover:underline">{o.orderNumber}</Link>
                          <p className="mt-0.5 text-[11px] text-ink-soft">{formatApiDate(o.createdAt)}</p>
                          <div className="mt-1 flex items-center gap-1">
                            <Badge tone="blue">{FULFILLMENT_LABEL[o.fulfillment]}</Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ink">{o.customerName}</p>
                          <p className="text-[11px] text-ink-soft">{o.customerPhone}</p>
                        </td>
                        <td className="max-w-[220px] px-4 py-3">
                          <p className="truncate text-xs text-ink">{o.items[0]?.productName || "-"}{o.items[0]?.variantName ? ` (${o.items[0].variantName})` : ""}{o.items[0]?.quantity ? ` ×${o.items[0].quantity}` : ""}</p>
                          {o.items.length > 1 ? <p className="text-[11px] text-ink-soft">+{o.items.length - 1} item lainnya</p> : null}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-display text-sm font-black text-ink">{formatRupiah(o.total)}</td>
                        <td className="px-4 py-3"><Badge tone={sm.tone}>{sm.short}</Badge></td>
                        <td className="px-4 py-3">
                          <Badge tone={pm.tone}>{o.payment ? `${PAYMENT_METHOD_SHORT[o.payment.method]} · ` : ""}{pm.label}</Badge>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`/admin/orders/${o.id}`} className="btn btn-outline btn-sm"><Eye className="h-3.5 w-3.5" /> Detail</Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="space-y-3 lg:hidden">
              {rows.map((o) => {
                const sm = ORDER_STATUS_META[o.status];
                const pm = PAYMENT_STATUS_META[o.paymentStatus];
                return (
                  <Link key={o.id} href={`/admin/orders/${o.id}`} className="card block p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-bold text-maroon">{o.orderNumber}</p>
                        <p className="mt-0.5 text-[11px] text-ink-soft">{formatApiDate(o.createdAt)}</p>
                      </div>
                      <Badge tone={sm.tone}>{sm.short}</Badge>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">{o.customerName} <span className="font-normal text-ink-soft">· {o.customerPhone}</span></p>
                    <p className="mt-0.5 line-clamp-1 text-xs text-ink-soft">{o.items.map((i) => `${i.quantity}× ${i.productName}`).join(", ")}</p>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display text-lg font-black text-ink">{formatRupiah(o.total)}</span>
                      <Badge tone={pm.tone}>{o.payment ? `${PAYMENT_METHOD_SHORT[o.payment.method]} · ` : ""}{pm.label}</Badge>
                    </div>
                  </Link>
                );
              })}
            </div>

            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}
