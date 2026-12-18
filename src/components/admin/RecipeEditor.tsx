"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChefHat, Plus, Save, Trash2 } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { formatRupiah, round2 } from "@/lib/format";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import type { RecipePayload } from "@/lib/recipe";

type Row = { key: string; ingredientId: string; quantity: string };

export function RecipeEditor({ initial }: { initial: RecipePayload }) {
  const [data, setData] = useState<RecipePayload>(initial);
  const [name, setName] = useState(initial.recipe?.name || `Resep ${initial.product.name}`);
  const [yieldQty, setYieldQty] = useState(String(initial.recipe?.yieldQty ?? 1));
  const [notes, setNotes] = useState(initial.recipe?.notes || "");
  const [isActive, setIsActive] = useState(initial.recipe?.isActive ?? true);
  const [rows, setRows] = useState<Row[]>(
    (initial.recipe?.items || []).map((i, idx) => ({ key: `${i.ingredientId}-${idx}`, ingredientId: i.ingredientId, quantity: String(i.quantity) }))
  );
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const ingMap = useMemo(() => new Map(data.ingredients.map((i) => [i.id, i])), [data.ingredients]);

  const computed = useMemo(() => {
    let total = 0;
    for (const r of rows) {
      const ing = ingMap.get(r.ingredientId);
      if (!ing) continue;
      total += (Number(r.quantity) || 0) * ing.costPerUnit;
    }
    const y = Number(yieldQty) > 0 ? Number(yieldQty) : 1;
    const hpp = total / y;
    const margin = data.product.priceSell > 0 ? ((data.product.priceSell - hpp) / data.product.priceSell) * 100 : 0;
    return { total: round2(total), hpp: Math.round(hpp * 100) / 100, margin: round2(margin) };
  }, [rows, ingMap, yieldQty, data.product.priceSell]);

  const addRow = () => setRows((r) => [...r, { key: `new-${Date.now()}-${Math.random()}`, ingredientId: "", quantity: "1" }]);
  const updateRow = (key: string, patch: Partial<Row>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const removeRow = (key: string) => setRows((r) => r.filter((x) => x.key !== key));

  const save = async () => {
    const validRows = rows.filter((r) => r.ingredientId && Number(r.quantity) > 0);
    if (validRows.length === 0) { toast("Tambahkan minimal satu bahan baku dengan jumlah > 0.", "error"); return; }
    const ids = validRows.map((r) => r.ingredientId);
    if (new Set(ids).size !== ids.length) { toast("Bahan baku yang sama tidak boleh dipilih dua kali.", "error"); return; }
    setSaving(true);
    try {
      const updated = await apiFetch<RecipePayload>(`/api/v1/products/${data.product.id}/recipe`, {
        method: "PUT",
        json: {
          name: name.trim() || `Resep ${data.product.name}`,
          yieldQty: Number(yieldQty) > 0 ? Number(yieldQty) : 1,
          notes: notes.trim(), isActive,
          items: validRows.map((r) => ({ ingredientId: r.ingredientId, quantity: Number(r.quantity), unitId: ingMap.get(r.ingredientId)?.unitId })),
        },
      });
      setData(updated);
      setRows((updated.recipe?.items || []).map((i, idx) => ({ key: `${i.ingredientId}-${idx}`, ingredientId: i.ingredientId, quantity: String(i.quantity) })));
      toast("Resep disimpan. HPP otomatis diterapkan ke harga modal produk.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setSaving(false); }
  };

  const removeRecipe = async () => {
    try {
      await apiFetch(`/api/v1/products/${data.product.id}/recipe`, { method: "DELETE" });
      toast("Resep dihapus. HPP kembali memakai harga modal manual.", "success");
      window.location.href = "/admin/products";
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div>
      <Link href="/admin/products" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition hover:text-maroon"><ArrowLeft className="h-4 w-4" /> Semua Produk</Link>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 overflow-hidden rounded-2xl bg-cream">
            {data.product.imageUrl ? (
               
              <img src={data.product.imageUrl} alt={data.product.name} className="h-full w-full object-cover" />
            ) : <div className="flex h-full w-full items-center justify-center text-2xl">🍲</div>}
          </div>
          <div>
            <p className="eyebrow text-orange">Resep &amp; Bill of Materials</p>
            <h1 className="font-display text-2xl font-black text-ink">{data.product.name}</h1>
            <p className="text-xs text-ink-soft">Harga jual {formatRupiah(data.product.priceSell)} · HPP tersimpan {formatRupiah(data.hpp)}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {data.recipe ? <button type="button" onClick={() => setDeleteOpen(true)} className="btn btn-outline btn-sm !text-rose-600"><Trash2 className="h-3.5 w-3.5" /> Hapus Resep</button> : null}
          <button type="button" onClick={save} disabled={saving} className="btn btn-maroon btn-sm"><Save className="h-3.5 w-3.5" /> {saving ? "Menyimpan..." : "Simpan Resep"}</button>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><ChefHat className="h-5 w-5 text-maroon" /> Informasi Resep</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_160px]">
              <div>
                <label className="label">Nama resep</label>
                <input value={name} onChange={(e) => setName(e.target.value)} className="field" />
              </div>
              <div>
                <label className="label">Hasil per produksi</label>
                <div className="flex items-center gap-2">
                  <input type="number" step="0.01" min="0.01" value={yieldQty} onChange={(e) => setYieldQty(e.target.value)} className="field" />
                  <span className="text-xs text-ink-soft">porsi</span>
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Catatan (opsional)</label>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="field min-h-[64px]" placeholder="Cara masak singkat, tips porsi, dll." />
              </div>
            </div>
            <label className="mt-3 inline-flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} className="h-4 w-4 accent-[#7b232b]" /> Resep aktif (dipakai untuk HPP &amp; pengurangan stok bahan)
            </label>
          </section>

          <section className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-black text-ink">Bahan Baku</h2>
                <p className="text-[11px] text-ink-soft">Jumlah bahan di bawah adalah untuk 1× resep (sesuai hasil produksi).</p>
              </div>
              <button type="button" onClick={addRow} className="btn btn-outline btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Bahan</button>
            </div>

            {rows.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-line bg-cream/50 px-4 py-8 text-center text-sm text-ink-soft">
                Belum ada bahan pada resep ini. Klik <strong>Tambah Bahan</strong> untuk memilih bahan baku dan jumlahnya.
              </div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {rows.map((r) => {
                  const ing = ingMap.get(r.ingredientId);
                  const subtotal = ing ? (Number(r.quantity) || 0) * ing.costPerUnit : 0;
                  return (
                    <div key={r.key} className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_110px_70px_110px_36px] sm:items-center">
                      <select value={r.ingredientId} onChange={(e) => updateRow(r.key, { ingredientId: e.target.value })} className="field !py-2 text-[13px]">
                        <option value="">— Pilih bahan baku —</option>
                        {data.ingredients.filter((i) => i.id === r.ingredientId || !rows.some((x) => x.ingredientId === i.id)).map((i) => (
                          <option key={i.id} value={i.id}>{i.name} · {formatRupiah(i.costPerUnit)}/{i.unit}</option>
                        ))}
                      </select>
                      <input type="number" step="0.001" min="0" value={r.quantity} onChange={(e) => updateRow(r.key, { quantity: e.target.value })} className="field !py-2 text-[13px]" placeholder="Jumlah" />
                      <span className="text-xs text-ink-soft">{ing?.unit || "—"}</span>
                      <span className="text-right text-[13px] font-semibold text-ink">{formatRupiah(subtotal)}</span>
                      <button type="button" onClick={() => removeRow(r.key)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus bahan"><Trash2 className="h-3.5 w-3.5" /></button>
                      {ing ? <p className="text-[10.5px] text-ink-soft sm:col-span-5 sm:-mt-1">Stok tersedia: {ing.stockQty} {ing.unit} · Harga per {ing.unit}: {formatRupiah(ing.costPerUnit)}</p> : null}
                    </div>
                  );
                })}
              </div>
            )}
            {data.ingredients.length === 0 ? <p className="mt-3 text-xs text-ink-soft">Belum ada bahan baku. Tambahkan di menu <Link href="/admin/inventory" className="font-semibold text-maroon underline">Persediaan</Link>.</p> : null}
          </section>
        </div>

        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="font-display text-lg font-black text-ink">Perhitungan HPP</h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between text-ink-soft"><dt>Total biaya bahan</dt><dd className="font-semibold text-ink">{formatRupiah(computed.total)}</dd></div>
              <div className="flex justify-between text-ink-soft"><dt>Hasil produksi</dt><dd className="font-semibold text-ink">{Number(yieldQty) || 1} porsi</dd></div>
              <div className="flex items-end justify-between border-t border-line pt-3"><dt className="font-semibold text-ink">HPP per porsi</dt><dd className="font-display text-2xl font-black text-maroon">{formatRupiah(computed.hpp)}</dd></div>
              <div className="flex justify-between text-ink-soft"><dt>Harga jual</dt><dd className="font-semibold text-ink">{formatRupiah(data.product.priceSell)}</dd></div>
              <div className="flex justify-between text-ink-soft"><dt>Laba kotor per porsi</dt><dd className="font-semibold text-emerald-700">{formatRupiah(Math.max(0, data.product.priceSell - computed.hpp))}</dd></div>
              <div className="flex justify-between text-ink-soft"><dt>Margin kotor</dt><dd className="font-semibold text-ink">{computed.margin.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</dd></div>
            </dl>
            <div className="mt-4 rounded-xl bg-cream px-3.5 py-3 text-[11px] leading-relaxed text-ink-soft">
              Saat resep disimpan, <strong className="text-ink">HPP per porsi otomatis diterapkan ke harga modal produk</strong> dan dipakai sebagai snapshot HPP di setiap penjualan.
            </div>
          </section>
          <div className="rounded-2xl border border-line bg-white p-4 text-xs leading-relaxed text-ink-soft">
            Setiap penjualan produk dengan resep aktif akan mengurangi <strong className="text-ink">stok bahan baku</strong> sesuai jumlah bahan × kuantitas pesanan, dalam satu transaksi database agar stok tidak minus.
          </div>
        </aside>
      </div>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Hapus resep produk?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteOpen(false)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={removeRecipe}>Hapus Resep</button></>}
      >
        <p className="text-sm text-ink-soft">Resep <strong className="text-ink">{data.product.name}</strong> akan dihapus. HPP produk akan kembali memakai harga modal manual.</p>
      </Modal>
    </div>
  );
}
