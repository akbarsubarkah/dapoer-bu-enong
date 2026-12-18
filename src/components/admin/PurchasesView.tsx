"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Plus, RefreshCw, Search, ShoppingBasket, Trash2, Truck } from "lucide-react";
import { apiRequest, apiFetch, errorMessage, formatApiDate, monthStartYmd, ymdTodayWIB } from "@/lib/client";
import { formatNumber, formatRupiah } from "@/lib/format";
import { Badge, EmptyState, StatCard } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, Pagination, TableSkeleton } from "./shared";

type SupplierOpt = { id: string; name: string };
type IngOpt = { id: string; name: string; unit: string; costPerUnit: number };
type PurchaseRow = {
  id: string; purchaseNumber: string; purchaseDate: string; status: string; total: number; notes: string | null;
  supplier: { id: string; name: string; phone: string | null } | null; createdBy: { name: string } | null;
  items: { id: string; quantity: number; unitCost: number; subtotal: number; ingredient: { name: string; unit: { symbol: string } | null } }[];
};

export function PurchasesView({ suppliers, ingredients }: { suppliers: SupplierOpt[]; ingredients: IngOpt[] }) {
  const today = ymdTodayWIB();
  const [from, setFrom] = useState(monthStartYmd());
  const [to, setTo] = useState(today);
  const [supplierId, setSupplierId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PurchaseRow[]>([]);
  const [meta, setMeta] = useState<{ total: number; totalPages: number; page: number; totalAmount?: number }>({ total: 0, totalPages: 1, page: 1, totalAmount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { setQ(search); setPage(1); }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ from, to, page: String(page), limit: "15" });
      if (supplierId) qs.set("supplierId", supplierId);
      if (q.trim()) qs.set("search", q.trim());
      const res = await apiRequest<PurchaseRow[]>(`/api/v1/purchases?${qs.toString()}`);
      setRows(res.data);
      setMeta(res.meta as never);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [from, to, supplierId, q, page]);

  useEffect(() => { void load(); }, [load, tick]);

  // Form pembelian
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ supplierId: "", date: today, notes: "", items: [] as { key: string; ingredientId: string; qty: string; unitCost: string }[] });

  const openCreate = () => {
    setForm({ supplierId: "", date: today, notes: "", items: [{ key: `${Date.now()}`, ingredientId: "", qty: "", unitCost: "" }] });
    setOpen(true);
  };
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, { key: `${Date.now()}-${Math.random()}`, ingredientId: "", qty: "", unitCost: "" }] }));
  const removeItem = (key: string) => setForm((f) => ({ ...f, items: f.items.filter((i) => i.key !== key) }));
  const updateItem = (key: string, patch: Partial<{ ingredientId: string; qty: string; unitCost: string }>) =>
    setForm((f) => ({
      ...f,
      items: f.items.map((i) => {
        if (i.key !== key) return i;
        const next = { ...i, ...patch };
        if (patch.ingredientId) {
          const ing = ingredients.find((x) => x.id === patch.ingredientId);
          if (ing && !next.unitCost) next.unitCost = String(ing.costPerUnit);
        }
        return next;
      }),
    }));

  const formTotal = useMemo(() => form.items.reduce((acc, i) => acc + (Number(i.qty) || 0) * (Number(i.unitCost) || 0), 0), [form.items]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = form.items.filter((i) => i.ingredientId && Number(i.qty) > 0);
    if (items.length === 0) { toast("Tambahkan minimal satu bahan dengan jumlah > 0.", "error"); return; }
    if (new Set(items.map((i) => i.ingredientId)).size !== items.length) { toast("Bahan yang sama tidak boleh dipilih dua kali.", "error"); return; }
    if (!form.date) { toast("Tanggal pembelian wajib diisi.", "error"); return; }
    setSaving(true);
    try {
      await apiFetch("/api/v1/purchases", {
        method: "POST",
        json: {
          supplierId: form.supplierId || null, purchaseDate: form.date, notes: form.notes.trim(),
          items: items.map((i) => ({ ingredientId: i.ingredientId, quantity: Number(i.qty), unitCost: Number(i.unitCost) || 0 })),
        },
      });
      toast("Pembelian dicatat & stok bahan baku bertambah.", "success");
      setOpen(false);
      setTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Pembelian</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Catat pembelian bahan baku dari supplier — stok dan harga rata-rata otomatis diperbarui.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Catat Pembelian</button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <StatCard label="Total Pembelian Periode" value={formatRupiah(meta.totalAmount || 0)} hint={`${from} s/d ${to}`} icon={<ShoppingBasket className="h-5 w-5" />} accent="maroon" />
        <StatCard label="Jumlah Transaksi" value={String(meta.total)} hint="Pembelian tercatat" icon={<ShoppingBasket className="h-5 w-5" />} accent="orange" />
        <StatCard label="Supplier Aktif" value={String(suppliers.length)} hint="Terdaftar di sistem" icon={<Truck className="h-5 w-5" />} accent="green" />
      </div>

      <div className="card mt-5 p-4">
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-6">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari no. pembelian, supplier, catatan..." className="field !py-2 !pl-9 text-[13px]" />
          </div>
          <select value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setPage(1); }} className="field !py-2 text-[13px] xl:col-span-2">
            <option value="">Semua Supplier</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="field !py-2 text-[12.5px]" aria-label="Dari tanggal" />
          <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="field !py-2 text-[12.5px]" aria-label="Sampai tanggal" />
        </div>
      </div>

      <div className="mt-4">
        {loading ? <TableSkeleton rows={5} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState title="Belum ada pembelian" description="Catat pembelian bahan baku untuk menambah stok dan riwayat belanja." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Catat Pembelian</button>} />
        ) : (
          <>
            <div className="card overflow-hidden">
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-[13px]">
                  <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                    <tr>
                      <th className="px-4 py-3 font-semibold">No. Pembelian</th>
                      <th className="px-4 py-3 font-semibold">Tanggal</th>
                      <th className="px-4 py-3 font-semibold">Supplier</th>
                      <th className="px-4 py-3 font-semibold">Item</th>
                      <th className="px-4 py-3 text-right font-semibold">Total</th>
                      <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {rows.map((p) => (
                      <Fragment key={p.id}>
                        <tr className="transition hover:bg-cream/25">
                          <td className="px-4 py-3"><p className="font-mono text-xs font-bold text-maroon">{p.purchaseNumber}</p><p className="text-[10px] text-ink-soft">oleh {p.createdBy?.name || "-"}</p></td>
                          <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatApiDate(p.purchaseDate)}</td>
                          <td className="px-4 py-3 font-semibold text-ink">{p.supplier?.name || "Tanpa supplier"}</td>
                          <td className="px-4 py-3 text-ink-soft">{p.items.length} bahan · {formatNumber(p.items.reduce((a, i) => a + i.quantity, 0), 2)} total qty</td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-display font-black text-ink">{formatRupiah(p.total)}</td>
                          <td className="px-4 py-3 text-right">
                            <button type="button" onClick={() => setExpanded(expanded === p.id ? null : p.id)} className="btn btn-outline btn-sm">
                              {expanded === p.id ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />} {expanded === p.id ? "Tutup" : "Detail"}
                            </button>
                          </td>
                        </tr>
                        {expanded === p.id ? (
                          <tr>
                            <td colSpan={6} className="bg-cream/30 px-4 py-4">
                              <table className="w-full text-[12.5px]">
                                <thead className="text-[10.5px] uppercase tracking-wide text-ink-soft">
                                  <tr><th className="py-1.5 text-left font-semibold">Bahan</th><th className="py-1.5 text-right font-semibold">Qty</th><th className="py-1.5 text-right font-semibold">Harga Satuan</th><th className="py-1.5 text-right font-semibold">Subtotal</th></tr>
                                </thead>
                                <tbody className="divide-y divide-line/70">
                                  {p.items.map((it) => (
                                    <tr key={it.id}>
                                      <td className="py-2 font-semibold text-ink">{it.ingredient.name}</td>
                                      <td className="py-2 text-right text-ink-soft">{formatNumber(it.quantity, 3)} {it.ingredient.unit?.symbol || ""}</td>
                                      <td className="py-2 text-right text-ink-soft">{formatRupiah(it.unitCost)}</td>
                                      <td className="py-2 text-right font-semibold text-ink">{formatRupiah(it.subtotal)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {p.notes ? <p className="mt-2 text-xs text-ink-soft"><strong className="text-ink">Catatan:</strong> {p.notes}</p> : null}
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile */}
              <div className="space-y-3 p-3 md:hidden">
                {rows.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-line bg-white p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div><p className="font-mono text-xs font-bold text-maroon">{p.purchaseNumber}</p><p className="text-[11px] text-ink-soft">{formatApiDate(p.purchaseDate)} · {p.supplier?.name || "Tanpa supplier"}</p></div>
                      <Badge tone="green">{p.status === "RECEIVED" ? "Diterima" : p.status}</Badge>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-ink">{formatRupiah(p.total)}</p>
                    <p className="text-xs text-ink-soft">{p.items.map((i) => `${i.ingredient.name} ${formatNumber(i.quantity, 2)}${i.ingredient.unit?.symbol || ""}`).join(", ")}</p>
                    {p.notes ? <p className="mt-1 text-xs text-ink-soft">Catatan: {p.notes}</p> : null}
                  </div>
                ))}
              </div>
            </div>
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} />
          </>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Catat Pembelian Bahan Baku" description="Stok bahan baku akan bertambah dan harga rata-rata diperbarui otomatis." size="lg"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Batal</button><button type="submit" form="purchase-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : `Simpan Pembelian · ${formatRupiah(formTotal)}`}</button></>}
      >
        <form id="purchase-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Tanggal pembelian</label>
              <input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="field" required />
            </div>
            <div>
              <label className="label">Supplier</label>
              <select value={form.supplierId} onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))} className="field">
                <option value="">— Tanpa supplier —</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Catatan</label>
              <input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="field" placeholder="Opsional" />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <p className="label">Daftar bahan dibeli</p>
              <button type="button" onClick={addItem} className="btn btn-outline btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Baris</button>
            </div>
            <div className="mt-2 space-y-2">
              {form.items.map((it) => {
                const ing = ingredients.find((x) => x.id === it.ingredientId);
                const subtotal = (Number(it.qty) || 0) * (Number(it.unitCost) || 0);
                return (
                  <div key={it.key} className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_100px_130px_110px_36px] sm:items-center">
                    <select value={it.ingredientId} onChange={(e) => updateItem(it.key, { ingredientId: e.target.value })} className="field !py-2 text-[13px]">
                      <option value="">— Pilih bahan —</option>
                      {ingredients.filter((x) => x.id === it.ingredientId || !form.items.some((y) => y.ingredientId === x.id)).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}
                    </select>
                    <input type="number" step="0.001" min="0" value={it.qty} onChange={(e) => updateItem(it.key, { qty: e.target.value })} className="field !py-2 text-[13px]" placeholder={`Qty ${ing?.unit || ""}`} />
                    <input type="number" min="0" step="0.01" value={it.unitCost} onChange={(e) => updateItem(it.key, { unitCost: e.target.value })} className="field !py-2 text-[13px]" placeholder="Harga satuan" />
                    <span className="text-right text-[13px] font-semibold text-ink">{formatRupiah(subtotal)}</span>
                    <button type="button" onClick={() => removeItem(it.key)} className="rounded-full p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus baris"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-right text-sm text-ink-soft">Total pembelian: <strong className="font-display text-xl font-black text-maroon">{formatRupiah(formTotal)}</strong></p>
          </div>
          {ingredients.length === 0 ? <p className="text-xs text-ink-soft">Belum ada bahan baku. Tambahkan dulu di menu <Link href="/admin/inventory" className="font-semibold text-maroon underline">Persediaan</Link>.</p> : null}
        </form>
      </Modal>
    </div>
  );
}
