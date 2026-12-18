"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Banknote, Download, FileSpreadsheet, FileText, Plus, RefreshCw, Trash2, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { FinanceSummary, ProfitLossRow } from "@/lib/finance";
import { apiFetch, apiRequest, errorMessage, formatApiDate, monthStartYmd, ymdTodayWIB } from "@/lib/client";
import { formatCompact, formatRupiah } from "@/lib/format";
import { Badge, EmptyState, StatCard } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, TableSkeleton } from "./shared";
import { cn } from "@/lib/cn";

type PLResponse = {
  summary: FinanceSummary;
  rows: ProfitLossRow[];
  totals: { omzet: number; discount: number; refunds: number; netSales: number; hpp: number; grossProfit: number; expenses: number; netProfit: number; orders: number };
  expenseLines: { categoryId: string; categoryName: string; amount: number }[];
  groupBy: string;
};
type ExpenseRow = {
  id: string; expenseNumber: string; date: string; description: string; amount: number; paymentMethod: string | null;
  reference: string | null; category: { id: string; name: string }; createdBy: { name: string } | null;
};
type ExpenseCat = { id: string; name: string; isActive: boolean };

export function FinanceView() {
  const [from, setFrom] = useState(monthStartYmd());
  const [to, setTo] = useState(ymdTodayWIB());
  const [data, setData] = useState<PLResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [expMeta, setExpMeta] = useState({ total: 0, page: 1, totalPages: 1, totalAmount: 0 });
  const [expPage, setExpPage] = useState(1);
  const [cats, setCats] = useState<ExpenseCat[]>([]);
  const [tick, setTick] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ categoryId: "", date: ymdTodayWIB(), description: "", amount: "", paymentMethod: "CASH", reference: "" });
  const [saving, setSaving] = useState(false);
  const [newCat, setNewCat] = useState("");
  const [savingCat, setSavingCat] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseRow | null>(null);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true); else setLoading(true);
    try {
      const [pl, exp, categories] = await Promise.all([
        apiFetch<PLResponse>(`/api/v1/finance/profit-loss?from=${from}&to=${to}&groupBy=day`),
        apiRequest<ExpenseRow[]>(`/api/v1/finance/expenses?from=${from}&to=${to}&page=${expPage}&limit=8`),
        apiFetch<ExpenseCat[]>("/api/v1/finance/expense-categories"),
      ]);
      setData(pl);
      setExpenses(exp.data);
      setExpMeta(exp.meta as never);
      setCats(categories);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); setRefreshing(false); }
  }, [from, to, expPage]);

  useEffect(() => { void load(); }, [load, tick]);

  const setPreset = (days: number | "month") => {
    const today = ymdTodayWIB();
    setTo(today);
    if (days === "month") setFrom(monthStartYmd());
    else {
      const d = new Date(`${today}T00:00:00+07:00`);
      const start = new Date(d.getTime() - (days - 1) * 86400000 + 7 * 3600000);
      setFrom(`${start.getUTCFullYear()}-${String(start.getUTCMonth() + 1).padStart(2, "0")}-${String(start.getUTCDate()).padStart(2, "0")}`);
    }
    setExpPage(1);
  };

  const s = data?.summary;
  const exportUrl = (format: string) => `/api/v1/finance/profit-loss/export?format=${format}&from=${from}&to=${to}&groupBy=day`;

  const openExpenseModal = () => {
    setForm({ categoryId: cats[0]?.id || "", date: ymdTodayWIB(), description: "", amount: "", paymentMethod: "CASH", reference: "" });
    setModalOpen(true);
  };

  const submitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.categoryId) { toast("Pilih kategori biaya.", "error"); return; }
    if (form.description.trim().length < 2) { toast("Keterangan minimal 2 karakter.", "error"); return; }
    if (!(Number(form.amount) > 0)) { toast("Nominal harus lebih dari 0.", "error"); return; }
    setSaving(true);
    try {
      await apiFetch("/api/v1/finance/expenses", {
        method: "POST",
        json: {
          categoryId: form.categoryId, date: form.date, description: form.description.trim(), amount: Number(form.amount),
          paymentMethod: form.paymentMethod || null, reference: form.reference.trim() || null,
        },
      });
      toast("Pengeluaran tercatat.", "success");
      setModalOpen(false);
      setTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const submitCategory = async () => {
    if (newCat.trim().length < 2) { toast("Nama kategori minimal 2 karakter.", "error"); return; }
    setSavingCat(true);
    try {
      const created = await apiFetch<ExpenseCat>("/api/v1/finance/expense-categories", { method: "POST", json: { name: newCat.trim() } });
      setCats((c) => [...c, created]);
      setForm((f) => ({ ...f, categoryId: created.id }));
      setNewCat("");
      toast("Kategori biaya ditambahkan.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setSavingCat(false); }
  };

  const confirmDeleteExpense = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/finance/expenses/${deleteTarget.id}`, { method: "DELETE" });
      toast("Pengeluaran dihapus.", "success");
      setDeleteTarget(null);
      setTick((t) => t + 1);
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  const chartRows = useMemo(() => (data?.rows || []).map((r) => ({ label: r.label, omzet: r.omzet, laba: r.netProfit, biaya: r.expenses })), [data]);

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-24" />)}</div>
        <div className="skeleton h-80" />
      </div>
    );
  }
  if (error || !data || !s) {
    return <ErrorPanel message={error || "Data keuangan tidak tersedia."} onRetry={() => void load()} />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Keuangan</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Laba rugi, arus kas, piutang, dan pengeluaran operasional — dihitung dari pesanan selesai (DELIVERED).</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void load(true)} className="btn btn-outline btn-sm"><RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin")} /> Refresh</button>
          <a href={exportUrl("pdf")} className="btn btn-outline btn-sm"><FileText className="h-3.5 w-3.5" /> PDF</a>
          <a href={exportUrl("xlsx")} className="btn btn-outline btn-sm"><FileSpreadsheet className="h-3.5 w-3.5" /> Excel</a>
          <a href={exportUrl("csv")} className="btn btn-outline btn-sm"><Download className="h-3.5 w-3.5" /> CSV</a>
        </div>
      </div>

      <div className="card flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label !mb-1 text-[11px]">Dari tanggal</label>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="field !w-auto !py-1.5 text-[13px]" />
        </div>
        <div>
          <label className="label !mb-1 text-[11px]">Sampai tanggal</label>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="field !w-auto !py-1.5 text-[13px]" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([{ label: "Hari Ini", v: 1 as const }, { label: "7 Hari", v: 7 as const }, { label: "30 Hari", v: 30 as const }, { label: "Bulan Ini", v: "month" as const }]).map((p) => (
            <button key={p.label} type="button" onClick={() => setPreset(p.v)} className="btn btn-outline btn-sm">{p.label}</button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          <button type="button" onClick={openExpenseModal} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Catat Pengeluaran</button>
        </div>
      </div>

      {/* KPI */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <StatCard label="Omzet" value={formatRupiah(s.omzet)} hint={`${s.realizedOrderCount} pesanan selesai`} icon={<TrendingUp className="h-5 w-5" />} accent="maroon" />
        <StatCard label="Penjualan Bersih" value={formatRupiah(s.netSales)} hint={`Diskon −${formatRupiah(s.discount)} · Retur −${formatRupiah(s.refunds)}`} icon={<Wallet className="h-5 w-5" />} accent="orange" />
        <StatCard label="HPP" value={formatRupiah(s.hpp)} hint={`${s.itemsSold} item terjual`} icon={<TrendingDown className="h-5 w-5" />} accent="amber" />
        <StatCard label="Laba Kotor" value={formatRupiah(s.grossProfit)} hint={`Margin kotor ${s.grossMarginPct.toLocaleString("id-ID")}%`} icon={<TrendingUp className="h-5 w-5" />} accent="green" />
        <StatCard label="Laba Bersih" value={formatRupiah(s.netProfit)} hint={`Margin bersih ${s.netMarginPct.toLocaleString("id-ID")}%`} icon={<Wallet className="h-5 w-5" />} accent={s.netProfit >= 0 ? "green" : "rose"} />
        <StatCard label="Uang Diterima" value={formatRupiah(s.cashReceived)} hint="Pembayaran berstatus PAID (berdasarkan paidAt)" icon={<Banknote className="h-5 w-5" />} accent="green" />
        <StatCard label="Piutang" value={formatRupiah(s.receivables)} hint={`${s.receivableOrders} pesanan selesai belum lunas`} icon={<Banknote className="h-5 w-5" />} accent={s.receivables > 0 ? "rose" : "green"} />
        <StatCard label="Pembelian Stok" value={formatRupiah(s.purchasesTotal)} hint="Pembelian bahan baku periode ini" icon={<Wallet className="h-5 w-5" />} accent="blue" />
        <StatCard label="Biaya Operasional" value={formatRupiah(s.expensesTotal)} hint="Pengeluaran tercatat periode ini" icon={<Wallet className="h-5 w-5" />} accent="rose" />
        <StatCard label="Nilai Persediaan" value={formatRupiah(s.inventoryValue)} hint="Stok saat ini × harga modal" icon={<Wallet className="h-5 w-5" />} accent="blue" />
      </div>

      {/* Laba rugi + chart */}
      <div className="grid gap-4 xl:grid-cols-[1.05fr_1fr]">
        <section className="card p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-black text-ink">Laporan Laba Rugi</h2>
              <p className="text-[11px] text-ink-soft">Periode {from} s/d {to}</p>
            </div>
            <Badge tone={s.netProfit >= 0 ? "green" : "red"}>{s.netProfit >= 0 ? "Laba" : "Rugi"}</Badge>
          </div>
          <table className="mt-4 w-full text-sm">
            <tbody className="divide-y divide-line">
              <tr><td className="py-2.5 text-ink-soft">Omzet Penjualan</td><td className="py-2.5 text-right font-semibold text-ink">{formatRupiah(s.omzet)}</td></tr>
              <tr><td className="py-2.5 text-ink-soft">Diskon &amp; Voucher</td><td className="py-2.5 text-right text-ink-soft">− {formatRupiah(s.discount)}</td></tr>
              <tr><td className="py-2.5 text-ink-soft">Retur / Refund</td><td className="py-2.5 text-right text-ink-soft">− {formatRupiah(s.refunds)}</td></tr>
              <tr className="bg-cream/50"><td className="px-2 py-2.5 font-bold text-ink">Penjualan Bersih</td><td className="px-2 py-2.5 text-right font-bold text-ink">{formatRupiah(s.netSales)}</td></tr>
              <tr><td className="py-2.5 text-ink-soft">Harga Pokok Penjualan (HPP)</td><td className="py-2.5 text-right text-ink-soft">− {formatRupiah(s.hpp)}</td></tr>
              <tr className="bg-cream/50"><td className="px-2 py-2.5 font-bold text-ink">Laba Kotor</td><td className="px-2 py-2.5 text-right font-bold text-ink">{formatRupiah(s.grossProfit)}</td></tr>
              <tr><td className="py-2.5 text-ink-soft">Biaya Operasional</td><td className="py-2.5 text-right text-ink-soft">− {formatRupiah(s.expensesTotal)}</td></tr>
              {data.expenseLines.map((e) => (
                <tr key={e.categoryId}><td className="py-1.5 pl-5 text-xs text-ink-soft">{e.categoryName}</td><td className="py-1.5 text-right text-xs text-ink-soft">{formatRupiah(e.amount)}</td></tr>
              ))}
              <tr className="border-t-2 border-maroon"><td className="py-3 font-display text-base font-black text-ink">Laba Bersih</td><td className={cn("py-3 text-right font-display text-xl font-black", s.netProfit >= 0 ? "text-emerald-700" : "text-rose-600")}>{formatRupiah(s.netProfit)}</td></tr>
            </tbody>
          </table>
          <div className="mt-4 grid gap-2 text-[11px] leading-relaxed text-ink-soft sm:grid-cols-2">
            <p><strong className="text-ink">Omzet</strong> = total penjualan produk sebelum biaya (pesanan selesai pada periode).</p>
            <p><strong className="text-ink">Laba Bersih</strong> = Laba Kotor − Biaya Operasional.</p>
            <p>Ongkir ditampilkan terpisah: <strong className="text-ink">{formatRupiah(s.deliveryIncome)}</strong> dan tidak dihitung dalam omzet.</p>
            <p>Pesanan pending/belum selesai tidak diakui sebagai pendapatan.</p>
          </div>
        </section>

        <section className="card p-5">
          <h2 className="font-display text-lg font-black text-ink">Tren Harian</h2>
          <p className="text-[11px] text-ink-soft">Omzet, laba bersih, dan biaya operasional per hari.</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartRows} margin={{ top: 5, right: 6, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f0e6da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#7a686b" }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
                <YAxis tickFormatter={(v) => formatCompact(Number(v))} tick={{ fontSize: 10.5, fill: "#7a686b" }} axisLine={false} tickLine={false} width={48} />
                <Tooltip formatter={(value) => formatRupiah(Number(value))} contentStyle={{ borderRadius: 12, borderColor: "#ecdfd0", fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="omzet" name="Omzet" fill="#7b232b" radius={[5, 5, 0, 0]} maxBarSize={18} />
                <Bar dataKey="laba" name="Laba Bersih" fill="#4c8c4a" radius={[5, 5, 0, 0]} maxBarSize={18} />
                <Bar dataKey="biaya" name="Biaya" fill="#ef8b2c" radius={[5, 5, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Pengeluaran */}
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-black text-ink">Pengeluaran Operasional</h2>
            <p className="text-[11px] text-ink-soft">Total periode ini: <strong className="text-ink">{formatRupiah(expMeta.totalAmount || 0)}</strong> · {expMeta.total} catatan</p>
          </div>
          <button type="button" onClick={openExpenseModal} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Catat Pengeluaran</button>
        </div>
        {expenses.length === 0 ? (
          <div className="p-5"><EmptyState title="Belum ada pengeluaran" description="Catat biaya operasional seperti gas, kemasan, transportasi, atau gaji agar laba bersih akurat." action={<button type="button" onClick={openExpenseModal} className="btn btn-maroon btn-sm">Catat Pengeluaran</button>} /></div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-cream/40 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Tanggal</th>
                    <th className="px-4 py-2.5 font-semibold">Kategori</th>
                    <th className="px-4 py-2.5 font-semibold">Keterangan</th>
                    <th className="px-4 py-2.5 font-semibold">Metode</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Nominal</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {expenses.map((ex) => (
                    <tr key={ex.id} className="hover:bg-cream/25">
                      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatApiDate(ex.date)}<p className="font-mono text-[10px]">{ex.expenseNumber}</p></td>
                      <td className="px-4 py-3"><Badge tone="amber">{ex.category.name}</Badge></td>
                      <td className="px-4 py-3"><p className="text-ink">{ex.description}</p>{ex.reference ? <p className="text-[11px] text-ink-soft">Ref: {ex.reference}</p> : null}</td>
                      <td className="px-4 py-3 text-ink-soft">{ex.paymentMethod || "-"}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-ink">{formatRupiah(ex.amount)}</td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => setDeleteTarget(ex)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus pengeluaran"><Trash2 className="h-3.5 w-3.5" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {expMeta.totalPages > 1 ? (
              <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-ink-soft">
                <span>Halaman {expMeta.page} dari {expMeta.totalPages}</span>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setExpPage((p) => Math.max(1, p - 1))} disabled={expPage <= 1} className="btn btn-outline btn-sm">Sebelumnya</button>
                  <button type="button" onClick={() => setExpPage((p) => Math.min(expMeta.totalPages, p + 1))} disabled={expPage >= expMeta.totalPages} className="btn btn-outline btn-sm">Berikutnya</button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* Modal pengeluaran */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Catat Pengeluaran" size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setModalOpen(false)}>Batal</button><button type="submit" form="expense-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan Pengeluaran"}</button></>}
      >
        <form id="expense-form" onSubmit={submitExpense} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Tanggal</label>
              <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="field" required />
            </div>
            <div>
              <label className="label">Kategori</label>
              <select value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))} className="field">
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
          </div>
          <div className="flex items-end gap-2 rounded-xl bg-cream/60 p-3">
            <div className="flex-1">
              <label className="label !mb-1 text-[11px]">Tambah kategori baru (opsional)</label>
              <input value={newCat} onChange={(e) => setNewCat(e.target.value)} className="field !py-1.5 text-[12.5px]" placeholder="Contoh: Perawatan Dapur" />
            </div>
            <button type="button" onClick={submitCategory} disabled={savingCat} className="btn btn-outline btn-sm">{savingCat ? "..." : "Tambah"}</button>
          </div>
          <div>
            <label className="label">Keterangan</label>
            <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="field" placeholder="Contoh: Gas LPG 3 kg x 4 tabung" required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Nominal (Rp)</label>
              <input type="number" min="1" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} className="field" required />
            </div>
            <div>
              <label className="label">Metode pembayaran</label>
              <select value={form.paymentMethod} onChange={(e) => setForm((f) => ({ ...f, paymentMethod: e.target.value }))} className="field">
                <option value="CASH">Tunai</option>
                <option value="BANK_TRANSFER">Transfer</option>
                <option value="QRIS">QRIS</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Referensi (opsional)</label>
            <input value={form.reference} onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} className="field" placeholder="No. nota / bukti" />
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus pengeluaran?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDeleteExpense}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">Catatan <strong className="text-ink">{deleteTarget?.description}</strong> sebesar <strong className="text-ink">{formatRupiah(deleteTarget?.amount || 0)}</strong> akan dihapus dan memengaruhi laporan laba rugi.</p>
      </Modal>
    </div>
  );
}
