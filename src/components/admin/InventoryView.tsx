"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, Boxes, PackagePlus, Pencil, Plus, RefreshCw, Search, SlidersHorizontal, Trash2, TriangleAlert } from "lucide-react";
import { apiFetch, errorMessage, formatApiDate } from "@/lib/client";
import { formatNumber, formatRupiah } from "@/lib/format";
import { Badge, EmptyState, StatCard } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, TableSkeleton } from "./shared";
import { cn } from "@/lib/cn";

type InventoryRow = {
  key: string; itemType: "PRODUCT" | "INGREDIENT"; id: string; name: string; sku: string | null; categoryName: string | null;
  unit: string; unitId: string | null; quantity: number; minStock: number; costPerUnit: number; value: number;
  status: "OUT" | "LOW" | "OK"; isActive: boolean; isAvailable?: boolean; balanceId: string | null;
};
type Overview = { products: InventoryRow[]; ingredients: InventoryRow[]; lowStock: InventoryRow[]; totalValue: number };
type Movement = {
  id: string; itemType: "PRODUCT" | "INGREDIENT"; movementType: string; quantity: number; balanceAfter: number;
  unitCost: number | null; notes: string | null; createdAt: string; referenceType: string | null;
  product: { name: string; unit: { symbol: string } | null } | null; ingredient: { name: string; unit: { symbol: string } | null } | null;
  createdBy: { name: string } | null;
};
type Unit = { id: string; name: string; symbol: string };

const MOVEMENT_LABEL: Record<string, string> = {
  INITIAL: "Stok Awal", IN: "Stok Masuk", OUT: "Stok Keluar", ADJUSTMENT: "Penyesuaian", SALE: "Penjualan",
  SALE_REVERT: "Batal Jual", PURCHASE: "Pembelian", WASTE: "Waste", OPNAME: "Opname", RETURN: "Retur",
};

const STATUS_BADGE: Record<string, { label: string; tone: "green" | "orange" | "red" }> = {
  OK: { label: "Stok Aman", tone: "green" }, LOW: { label: "Stok Menipis", tone: "orange" }, OUT: { label: "Stok Habis", tone: "red" },
};

const emptyIngredient = (units: Unit[]) => ({ name: "", sku: "", unitId: units[0]?.id || "", costPerUnit: "0", minStock: "0", initialStock: "0", isActive: true });

export function InventoryView({ initial, units }: { initial: Overview; units: Unit[] }) {
  const [data, setData] = useState<Overview>(initial);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [tab, setTab] = useState<"PRODUCT" | "INGREDIENT">("PRODUCT");
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);

  const [stockIn, setStockIn] = useState<{ open: boolean; item: InventoryRow | null; qty: string; unitCost: string; notes: string }>({ open: false, item: null, qty: "", unitCost: "", notes: "" });
  const [adjust, setAdjust] = useState<{ open: boolean; item: InventoryRow | null; mode: "delta" | "set"; qty: string; movementType: "ADJUSTMENT" | "WASTE" | "OPNAME" | "RETURN"; reason: string }>({ open: false, item: null, mode: "delta", qty: "", movementType: "ADJUSTMENT", reason: "" });
  const [ingModal, setIngModal] = useState<{ open: boolean; id: string | null; form: ReturnType<typeof emptyIngredient> }>({ open: false, id: null, form: emptyIngredient(units) });
  const [deleteTarget, setDeleteTarget] = useState<InventoryRow | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, mv] = await Promise.all([
        apiFetch<Overview>("/api/v1/inventory"),
        apiFetch<Movement[]>("/api/v1/inventory/movements?limit=12"),
      ]);
      setData(ov);
      setMovements(mv);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load, refreshTick]);

  const rows = useMemo(() => {
    const source = tab === "PRODUCT" ? data.products : data.ingredients;
    return source.filter((r) => {
      if (lowOnly && r.status === "OK") return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !(r.sku || "").toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [data, tab, lowOnly, search]);

  const openStockIn = (item: InventoryRow) => {
    setStockIn({ open: true, item, qty: "", unitCost: item.itemType === "INGREDIENT" ? String(item.costPerUnit) : "", notes: "" });
  };
  const openAdjust = (item: InventoryRow) => {
    setAdjust({ open: true, item, mode: "delta", qty: "", movementType: "ADJUSTMENT", reason: "" });
  };

  const submitStockIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = stockIn.item;
    if (!item) return;
    const qty = Number(stockIn.qty);
    if (!(qty > 0)) { toast("Jumlah harus lebih dari 0.", "error"); return; }
    setSaving(true);
    try {
      await apiFetch("/api/v1/inventory/stock-in", {
        method: "POST",
        json: {
          itemType: item.itemType, ...(item.itemType === "PRODUCT" ? { productId: item.id } : { ingredientId: item.id }),
          quantity: qty, ...(stockIn.unitCost.trim() ? { unitCost: Number(stockIn.unitCost) } : {}), notes: stockIn.notes.trim() || undefined,
        },
      });
      toast("Stok masuk dicatat.", "success");
      setStockIn((s) => ({ ...s, open: false }));
      setRefreshTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const submitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    const item = adjust.item;
    if (!item) return;
    if (!adjust.qty.trim() || Number.isNaN(Number(adjust.qty))) { toast("Masukkan jumlah yang valid.", "error"); return; }
    if (adjust.mode === "delta" && adjust.qty.startsWith("-") && !["ADJUSTMENT"].includes(adjust.movementType)) { toast("Untuk WASTE/RETURN/OPNAME gunakan angka positif.", "error"); return; }
    if (adjust.reason.trim().length < 3) { toast("Alasan minimal 3 karakter.", "error"); return; }
    setSaving(true);
    try {
      await apiFetch("/api/v1/inventory/adjustment", {
        method: "POST",
        json: {
          itemType: item.itemType, ...(item.itemType === "PRODUCT" ? { productId: item.id } : { ingredientId: item.id }),
          mode: adjust.mode === "set" && adjust.movementType !== "OPNAME" && adjust.movementType !== "ADJUSTMENT"
            ? "set" : adjust.movementType === "OPNAME" || adjust.mode === "set" ? "set" : "delta",
          quantity: Number(adjust.qty), movementType: adjust.movementType, reason: adjust.reason.trim(),
        },
      });
      toast("Penyesuaian stok disimpan.", "success");
      setAdjust((s) => ({ ...s, open: false }));
      setRefreshTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const openIngredientCreate = () => setIngModal({ open: true, id: null, form: emptyIngredient(units) });
  const openIngredientEdit = (r: InventoryRow) => setIngModal({
    open: true, id: r.id,
    form: { name: r.name, sku: r.sku || "", unitId: r.unitId || units[0]?.id || "", costPerUnit: String(r.costPerUnit), minStock: String(r.minStock), initialStock: "0", isActive: r.isActive },
  });

  const submitIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = ingModal.form;
    if (f.name.trim().length < 2) { toast("Nama bahan baku minimal 2 karakter.", "error"); return; }
    if (!f.unitId) { toast("Pilih satuan bahan baku.", "error"); return; }
    setSaving(true);
    const payload: Record<string, unknown> = {
      name: f.name.trim(), sku: f.sku.trim() || null, unitId: f.unitId, costPerUnit: Number(f.costPerUnit) || 0,
      minStock: Number(f.minStock) || 0, isActive: f.isActive,
    };
    if (!ingModal.id) payload.initialStock = Number(f.initialStock) || 0;
    try {
      if (ingModal.id) await apiFetch(`/api/v1/ingredients/${ingModal.id}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/ingredients", { method: "POST", json: payload });
      toast(ingModal.id ? "Bahan baku diperbarui" : "Bahan baku ditambahkan", "success");
      setIngModal((m) => ({ ...m, open: false }));
      setRefreshTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const confirmDeleteIngredient = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/ingredients/${deleteTarget.id}`, { method: "DELETE" });
      toast("Bahan baku dihapus", "success");
      setDeleteTarget(null);
      setRefreshTick((t) => t + 1);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const currentList = tab === "PRODUCT" ? data.products : data.ingredients;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Persediaan</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Kelola stok produk jadi dan bahan baku, catat stok masuk, penyesuaian, waste, dan stock opname.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setRefreshTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} /> Refresh</button>
          <button type="button" onClick={openIngredientCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Bahan Baku</button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Nilai Persediaan" value={formatRupiah(data.totalValue)} hint="Stok × harga modal saat ini" icon={<Boxes className="h-5 w-5" />} accent="maroon" />
        <StatCard label="Stok Menipis / Habis" value={String(data.lowStock.length)} hint="Perlu segera dibeli/diisi" icon={<TriangleAlert className="h-5 w-5" />} accent={data.lowStock.length > 0 ? "rose" : "green"} />
        <StatCard label="Produk Jadi" value={String(data.products.length)} hint="Menu siap jual" icon={<PackagePlus className="h-5 w-5" />} accent="orange" />
        <StatCard label="Bahan Baku" value={String(data.ingredients.length)} hint="Bahan untuk dapur & resep" icon={<SlidersHorizontal className="h-5 w-5" />} accent="blue" />
      </div>

      <div className="card mt-5 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex gap-2">
            <button type="button" onClick={() => setTab("PRODUCT")} className={cn("btn btn-sm", tab === "PRODUCT" ? "btn-maroon" : "btn-outline")}>Produk Jadi ({data.products.length})</button>
            <button type="button" onClick={() => setTab("INGREDIENT")} className={cn("btn btn-sm", tab === "INGREDIENT" ? "btn-maroon" : "btn-outline")}>Bahan Baku ({data.ingredients.length})</button>
          </div>
          <div className="flex flex-1 flex-wrap items-center gap-2 lg:justify-end">
            <div className="relative min-w-[200px] flex-1 lg:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari item..." className="field !py-2 !pl-9 text-[13px]" />
            </div>
            <button type="button" onClick={() => setLowOnly((v) => !v)} className={cn("btn btn-sm border", lowOnly ? "border-rose-300 bg-rose-50 text-rose-700" : "btn-outline")}>Hanya Menipis/Habis</button>
          </div>
        </div>
      </div>

      <div className="mt-4">
        {loading && rows.length === 0 ? <TableSkeleton rows={5} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState title="Tidak ada item" description={search || lowOnly ? "Tidak ada item yang cocok dengan filter." : tab === "PRODUCT" ? "Belum ada produk. Tambahkan produk terlebih dahulu." : "Belum ada bahan baku."} action={tab === "INGREDIENT" ? <button type="button" onClick={openIngredientCreate} className="btn btn-maroon btn-sm">Tambah Bahan Baku</button> : undefined} />
        ) : (
          <>
            <div className="card hidden overflow-x-auto xl:block">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">{tab === "PRODUCT" ? "Produk" : "Bahan Baku"}</th>
                    <th className="px-4 py-3 text-right font-semibold">Stok</th>
                    <th className="px-4 py-3 text-right font-semibold">Min.</th>
                    <th className="px-4 py-3 text-right font-semibold">Harga / {tab === "PRODUCT" ? "Modal" : "Satuan"}</th>
                    <th className="px-4 py-3 text-right font-semibold">Nilai</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.key} className={cn("transition hover:bg-cream/25", r.status === "OUT" && "bg-rose-50/40")}>
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{r.name}</p>
                        <p className="text-[11px] text-ink-soft">{r.sku ? `SKU ${r.sku} · ` : ""}{r.categoryName || "Bahan baku"}</p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span className="font-display text-base font-black text-ink">{formatNumber(r.quantity, 3)}</span> <span className="text-[11px] text-ink-soft">{r.unit}</span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-ink-soft">{formatNumber(r.minStock, 2)} {r.unit}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-ink-soft">{formatRupiah(r.costPerUnit)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-ink">{formatRupiah(r.value)}</td>
                      <td className="px-4 py-3"><Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button type="button" onClick={() => openStockIn(r)} className="btn btn-outline btn-sm"><ArrowDownCircle className="h-3.5 w-3.5" /> Stok Masuk</button>
                          <button type="button" onClick={() => openAdjust(r)} className="btn btn-outline btn-sm"><SlidersHorizontal className="h-3.5 w-3.5" /> Penyesuaian</button>
                          {tab === "INGREDIENT" ? (
                            <>
                              <button type="button" onClick={() => openIngredientEdit(r)} className="btn btn-ghost btn-sm" aria-label="Edit bahan"><Pencil className="h-3.5 w-3.5" /></button>
                              <button type="button" onClick={() => setDeleteTarget(r)} className="btn btn-ghost btn-sm !text-rose-600" aria-label="Hapus bahan"><Trash2 className="h-3.5 w-3.5" /></button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 xl:hidden">
              {rows.map((r) => (
                <div key={r.key} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-ink">{r.name}</p>
                      <p className="text-[11px] text-ink-soft">{r.sku ? `SKU ${r.sku} · ` : ""}{r.categoryName || "Bahan baku"}</p>
                    </div>
                    <Badge tone={STATUS_BADGE[r.status].tone}>{STATUS_BADGE[r.status].label}</Badge>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl bg-cream px-2 py-2"><p className="text-ink-soft">Stok</p><p className="font-display text-base font-black text-ink">{formatNumber(r.quantity, 3)} {r.unit}</p></div>
                    <div className="rounded-xl bg-cream px-2 py-2"><p className="text-ink-soft">Min.</p><p className="font-semibold text-ink">{formatNumber(r.minStock, 2)}</p></div>
                    <div className="rounded-xl bg-cream px-2 py-2"><p className="text-ink-soft">Nilai</p><p className="font-semibold text-ink">{formatRupiah(r.value)}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" onClick={() => openStockIn(r)} className="btn btn-outline btn-sm flex-1"><ArrowUpCircle className="h-3.5 w-3.5" /> Stok Masuk</button>
                    <button type="button" onClick={() => openAdjust(r)} className="btn btn-outline btn-sm flex-1"><SlidersHorizontal className="h-3.5 w-3.5" /> Sesuaikan</button>
                    {tab === "INGREDIENT" ? (
                      <>
                        <button type="button" onClick={() => openIngredientEdit(r)} className="btn btn-outline btn-sm"><Pencil className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => setDeleteTarget(r)} className="btn btn-ghost btn-sm !text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Riwayat mutasi */}
      <section className="card mt-6 overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-black text-ink">Riwayat Pergerakan Stok Terbaru</h2>
            <p className="text-[11px] text-ink-soft">12 mutasi terakhir dari seluruh produk &amp; bahan baku.</p>
          </div>
        </div>
        {movements.length === 0 ? <p className="px-5 py-6 text-sm text-ink-soft">Belum ada pergerakan stok.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="bg-cream/40 text-[10.5px] uppercase tracking-wide text-ink-soft">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Waktu</th>
                  <th className="px-4 py-2.5 font-semibold">Item</th>
                  <th className="px-4 py-2.5 font-semibold">Jenis</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Qty</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Saldo</th>
                  <th className="px-4 py-2.5 font-semibold">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{formatApiDate(m.createdAt)}</td>
                    <td className="px-4 py-2.5 font-semibold text-ink">{m.product?.name || m.ingredient?.name || "-"} <span className="font-normal text-ink-soft">({m.product?.unit?.symbol || m.ingredient?.unit?.symbol || "-"})</span></td>
                    <td className="px-4 py-2.5"><Badge tone={m.quantity >= 0 ? "green" : "red"}>{MOVEMENT_LABEL[m.movementType] || m.movementType}</Badge></td>
                    <td className={cn("whitespace-nowrap px-4 py-2.5 text-right font-bold", m.quantity >= 0 ? "text-emerald-700" : "text-rose-600")}>{m.quantity >= 0 ? "+" : ""}{formatNumber(m.quantity, 3)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-ink-soft">{formatNumber(m.balanceAfter, 3)}</td>
                    <td className="max-w-[260px] truncate px-4 py-2.5 text-ink-soft">{m.notes || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modal stok masuk */}
      <Modal open={stockIn.open} onClose={() => setStockIn((s) => ({ ...s, open: false }))} title={`Stok Masuk — ${stockIn.item?.name || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setStockIn((s) => ({ ...s, open: false }))}>Batal</button><button type="submit" form="stockin-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan Stok Masuk"}</button></>}
      >
        <form id="stockin-form" onSubmit={submitStockIn} className="space-y-4">
          <div className="rounded-xl bg-cream px-3.5 py-2.5 text-sm text-ink-soft">Stok saat ini: <strong className="text-ink">{formatNumber(stockIn.item?.quantity || 0, 3)} {stockIn.item?.unit}</strong></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Jumlah masuk ({stockIn.item?.unit})</label>
              <input type="number" step="0.001" min="0" value={stockIn.qty} onChange={(e) => setStockIn((s) => ({ ...s, qty: e.target.value }))} className="field" placeholder="0" required />
            </div>
            {stockIn.item?.itemType === "INGREDIENT" ? (
              <div>
                <label className="label">Harga beli per {stockIn.item?.unit} (Rp) <span className="font-normal text-ink-soft/70">(opsional)</span></label>
                <input type="number" min="0" value={stockIn.unitCost} onChange={(e) => setStockIn((s) => ({ ...s, unitCost: e.target.value }))} className="field" />
                <p className="mt-1 text-[10px] text-ink-soft">Harga rata-rata (moving average) diperbarui otomatis.</p>
              </div>
            ) : null}
          </div>
          <div>
            <label className="label">Catatan</label>
            <input value={stockIn.notes} onChange={(e) => setStockIn((s) => ({ ...s, notes: e.target.value }))} className="field" placeholder="Contoh: produksi pagi, sisa masak, koreksi hitung" />
          </div>
        </form>
      </Modal>

      {/* Modal penyesuaian */}
      <Modal open={adjust.open} onClose={() => setAdjust((s) => ({ ...s, open: false }))} title={`Penyesuaian Stok — ${adjust.item?.name || ""}`} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setAdjust((s) => ({ ...s, open: false }))}>Batal</button><button type="submit" form="adjust-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan Penyesuaian"}</button></>}
      >
        <form id="adjust-form" onSubmit={submitAdjust} className="space-y-4">
          <div className="rounded-xl bg-cream px-3.5 py-2.5 text-sm text-ink-soft">Stok saat ini: <strong className="text-ink">{formatNumber(adjust.item?.quantity || 0, 3)} {adjust.item?.unit}</strong></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label">Jenis penyesuaian</label>
              <select
                value={adjust.movementType}
                onChange={(e) => {
                  const mt = e.target.value as typeof adjust.movementType;
                  setAdjust((s) => ({ ...s, movementType: mt, mode: mt === "OPNAME" ? "set" : "delta" }));
                }}
                className="field"
              >
                <option value="ADJUSTMENT">Penyesuaian umum (+/-)</option>
                <option value="WASTE">Waste / bahan terbuang (kurangi)</option>
                <option value="OPNAME">Stock opname (set stok baru)</option>
                <option value="RETURN">Retur ke supplier (kurangi)</option>
              </select>
            </div>
            <div>
              <label className="label">{adjust.mode === "set" ? "Stok baru (hasil hitung)" : "Jumlah"} ({adjust.item?.unit})</label>
              <input type="number" step="0.001" value={adjust.qty} onChange={(e) => setAdjust((s) => ({ ...s, qty: e.target.value }))} className="field" placeholder={adjust.mode === "set" ? "Contoh: 12" : adjust.movementType === "ADJUSTMENT" ? "Boleh minus, contoh: -2" : "Contoh: 1"} required />
              <p className="mt-1 text-[10px] text-ink-soft">
                {adjust.mode === "set" ? "Sistem menghitung selisih dan mencatatnya sebagai stock opname." : adjust.movementType === "ADJUSTMENT" ? "Gunakan angka negatif untuk mengurangi stok." : "Masukkan angka positif — sistem otomatis mengurangi stok."}
              </p>
            </div>
          </div>
          <div>
            <label className="label">Alasan / catatan</label>
            <textarea value={adjust.reason} onChange={(e) => setAdjust((s) => ({ ...s, reason: e.target.value }))} className="field min-h-[72px]" placeholder="Contoh: stock opname mingguan, bahan gosong, retur ke supplier" required />
          </div>
        </form>
      </Modal>

      {/* Modal bahan baku */}
      <Modal open={ingModal.open} onClose={() => setIngModal((m) => ({ ...m, open: false }))} title={ingModal.id ? "Edit Bahan Baku" : "Tambah Bahan Baku"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setIngModal((m) => ({ ...m, open: false }))}>Batal</button><button type="submit" form="ing-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan"}</button></>}
      >
        <form id="ing-form" onSubmit={submitIngredient} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Nama bahan baku</label>
            <input value={ingModal.form.name} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, name: e.target.value } }))} className="field" placeholder="Contoh: Minyak Goreng" required />
          </div>
          <div>
            <label className="label">SKU (opsional)</label>
            <input value={ingModal.form.sku} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, sku: e.target.value } }))} className="field" />
          </div>
          <div>
            <label className="label">Satuan</label>
            <select value={ingModal.form.unitId} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, unitId: e.target.value } }))} className="field">
              {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.symbol})</option>)}
            </select>
          </div>
          <div>
            <label className="label">Harga per satuan (Rp)</label>
            <input type="number" min="0" step="0.01" value={ingModal.form.costPerUnit} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, costPerUnit: e.target.value } }))} className="field" />
          </div>
          <div>
            <label className="label">Minimum stok</label>
            <input type="number" min="0" step="0.001" value={ingModal.form.minStock} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, minStock: e.target.value } }))} className="field" />
          </div>
          {!ingModal.id ? (
            <div>
              <label className="label">Stok awal</label>
              <input type="number" min="0" step="0.001" value={ingModal.form.initialStock} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, initialStock: e.target.value } }))} className="field" />
            </div>
          ) : null}
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={ingModal.form.isActive} onChange={(e) => setIngModal((m) => ({ ...m, form: { ...m.form, isActive: e.target.checked } }))} className="h-4 w-4 accent-[#7b232b]" /> Bahan baku aktif
          </label>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus bahan baku?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDeleteIngredient} disabled={saving}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">Bahan baku <strong className="text-ink">{deleteTarget?.name}</strong> akan dihapus (soft delete). Bahan yang masih dipakai di resep aktif tidak dapat dihapus.</p>
      </Modal>
    </div>
  );
}
