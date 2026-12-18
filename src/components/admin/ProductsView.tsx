"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChefHat, ImagePlus, Pencil, Plus, RefreshCw, Search, Trash2, X } from "lucide-react";
import { apiFetch, errorMessage, uploadFile } from "@/lib/client";
import { formatRupiah } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, TableSkeleton } from "./shared";
import { cn } from "@/lib/cn";

type VariantRow = { id?: string; name: string; priceDelta: number; isDefault: boolean; isActive: boolean; sortOrder: number };
type ProductRow = {
  id: string; name: string; slug: string; sku: string; barcode: string | null; categoryId: string; categoryName: string;
  description: string; imageUrl: string | null; imageUrls: string[];
  priceCost: number; priceSell: number; pricePromo: number | null; effectivePrice: number; unitId: string | null; unit: string;
  trackStock: boolean; stockQty: number; minStock: number; isActive: boolean; isAvailable: boolean; isFeatured: boolean;
  prepTimeMinutes: number; soldCount: number; sortOrder: number; ratingAvg: number; ratingCount: number;
  recipeCost: number | null; variants: VariantRow[];
};
type Cat = { id: string; name: string; isActive: boolean };
type Unit = { id: string; name: string; symbol: string };

type FormState = {
  name: string; sku: string; barcode: string; categoryId: string; description: string;
  priceCost: string; priceSell: string; pricePromo: string; unitId: string;
  trackStock: boolean; isAvailable: boolean; isActive: boolean; isFeatured: boolean;
  prepTimeMinutes: string; minStock: string; initialStock: string;
  imageUrls: string[]; variants: { name: string; priceDelta: string; isDefault: boolean }[];
};

const emptyForm = (categories: Cat[], units: Unit[]): FormState => ({
  name: "", sku: "", barcode: "", categoryId: categories[0]?.id || "", description: "",
  priceCost: "0", priceSell: "", pricePromo: "", unitId: units[0]?.id || "",
  trackStock: true, isAvailable: true, isActive: true, isFeatured: false,
  prepTimeMinutes: "15", minStock: "3", initialStock: "0",
  imageUrls: [], variants: [{ name: "Standar", priceDelta: "0", isDefault: true }],
});

export function ProductsView({ initialProducts, categories, units }: { initialProducts: ProductRow[]; categories: Cat[]; units: Unit[] }) {
  const [products, setProducts] = useState<ProductRow[]>(initialProducts);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [status, setStatus] = useState("");
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(() => emptyForm(categories, units));
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductRow | null>(null);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      const s = q !== undefined ? q : search;
      if (s.trim()) qs.set("search", s.trim());
      if (categoryId) qs.set("categoryId", categoryId);
      if (status) qs.set("status", status);
      const res = await apiFetch<ProductRow[]>(`/api/v1/products?${qs.toString()}`);
      setProducts(res);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [search, categoryId, status]);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => void load(), 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [search, categoryId, status, load]);

  const openCreate = () => { setEditingId(null); setForm(emptyForm(categories, units)); setModalOpen(true); };
  const openEdit = (p: ProductRow) => {
    setEditingId(p.id);
    setForm({
      name: p.name, sku: p.sku, barcode: p.barcode || "", categoryId: p.categoryId, description: p.description || "",
      priceCost: String(p.priceCost), priceSell: String(p.priceSell), pricePromo: p.pricePromo ? String(p.pricePromo) : "",
      unitId: p.unitId || "", trackStock: p.trackStock, isAvailable: p.isAvailable, isActive: p.isActive, isFeatured: p.isFeatured,
      prepTimeMinutes: String(p.prepTimeMinutes), minStock: String(p.minStock), initialStock: "0",
      imageUrls: p.imageUrls.length > 0 ? p.imageUrls : p.imageUrl ? [p.imageUrl] : [],
      variants: p.variants.length > 0 ? p.variants.map((v) => ({ name: v.name, priceDelta: String(v.priceDelta), isDefault: v.isDefault })) : [{ name: "Standar", priceDelta: "0", isDefault: true }],
    });
    setModalOpen(true);
  };

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const onUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const up = await uploadFile(file, "product");
        urls.push(up.url);
      }
      setForm((f) => ({ ...f, imageUrls: [...f.imageUrls, ...urls].slice(0, 8) }));
      toast(`${urls.length} gambar diunggah`, "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setUploading(false); }
  };

  const addVariant = () => set("variants", [...form.variants, { name: "", priceDelta: "0", isDefault: form.variants.length === 0 }]);
  const removeVariant = (idx: number) => set("variants", form.variants.filter((_, i) => i !== idx));
  const updateVariant = (idx: number, patch: Partial<FormState["variants"][number]>) =>
    set("variants", form.variants.map((v, i) => (i === idx ? { ...v, ...patch } : patch.isDefault ? { ...v, isDefault: false } : v)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { toast("Nama produk minimal 2 karakter.", "error"); return; }
    if (!form.categoryId) { toast("Pilih kategori produk.", "error"); return; }
    if (!(Number(form.priceSell) > 0)) { toast("Harga jual harus lebih dari 0.", "error"); return; }
    const cleanVariants = form.variants.filter((v) => v.name.trim().length > 0);
    if (cleanVariants.some((v) => v.name.trim().length === 0)) { toast("Nama varian tidak boleh kosong.", "error"); return; }
    if (cleanVariants.length > 0 && !cleanVariants.some((v) => v.isDefault)) cleanVariants[0].isDefault = true;
    setSaving(true);
    const payload: Record<string, unknown> = {
      name: form.name.trim(), sku: form.sku.trim(), barcode: form.barcode.trim() || null, categoryId: form.categoryId,
      description: form.description.trim(), imageUrl: form.imageUrls[0] || null, imageUrls: form.imageUrls,
      priceCost: Number(form.priceCost) || 0, priceSell: Number(form.priceSell), pricePromo: form.pricePromo.trim() ? Number(form.pricePromo) : null,
      unitId: form.unitId || null, trackStock: form.trackStock, isAvailable: form.isAvailable, isActive: form.isActive,
      isFeatured: form.isFeatured, prepTimeMinutes: Number(form.prepTimeMinutes) || 15, minStock: Number(form.minStock) || 0,
      variants: cleanVariants.map((v, i) => ({ name: v.name.trim(), priceDelta: Number(v.priceDelta) || 0, isDefault: v.isDefault, isActive: true, sortOrder: i })),
    };
    if (!editingId) payload.initialStock = Number(form.initialStock) || 0;
    try {
      if (editingId) await apiFetch(`/api/v1/products/${editingId}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/products", { method: "POST", json: payload });
      toast(editingId ? "Produk diperbarui" : "Produk ditambahkan", "success");
      setModalOpen(false);
      await load();
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/products/${deleteTarget.id}`, { method: "DELETE" });
      toast("Produk dihapus (soft delete)", "success");
      setDeleteTarget(null);
      await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Produk</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Kelola menu, harga, varian, stok, dan resep HPP.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Produk</button>
        </div>
      </div>

      <div className="card mt-5 p-4">
        <div className="grid gap-2.5 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama produk atau SKU..." className="field !py-2 !pl-9 text-[13px]" />
          </div>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="field !py-2 text-[13px]">
            <option value="">Semua Kategori</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className="field !py-2 text-[13px]">
            <option value="">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            <option value="out">Habis / Tidak Tersedia</option>
          </select>
        </div>
      </div>

      <div className="mt-4">
        {loading ? <TableSkeleton rows={6} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : products.length === 0 ? (
          <EmptyState title="Belum ada produk" description="Tambahkan menu pertama Anda untuk mulai berjualan." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Tambah Produk</button>} />
        ) : (
          <>
            {/* Desktop */}
            <div className="card hidden overflow-x-auto xl:block">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Produk</th>
                    <th className="px-4 py-3 font-semibold">Kategori</th>
                    <th className="px-4 py-3 text-right font-semibold">Harga Jual</th>
                    <th className="px-4 py-3 text-right font-semibold">Modal / HPP</th>
                    <th className="px-4 py-3 text-right font-semibold">Stok</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {products.map((p) => (
                    <tr key={p.id} className="transition hover:bg-cream/25">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-cream">
                            {p.imageUrl ? (
                               
                              <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
                            ) : <div className="flex h-full w-full items-center justify-center text-lg">🍲</div>}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-ink">{p.name}</p>
                            <p className="text-[11px] text-ink-soft">SKU {p.sku} · {p.unit}{p.isFeatured ? " · Favorit" : ""}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-soft">{p.categoryName}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span className="font-semibold text-ink">{formatRupiah(p.effectivePrice)}</span>
                        {p.pricePromo ? <span className="block text-[11px] text-ink-soft line-through">{formatRupiah(p.priceSell)}</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-ink-soft">
                        {formatRupiah(p.recipeCost !== null ? p.recipeCost : p.priceCost)}
                        {p.recipeCost !== null ? <span className="block text-[10px] text-emerald-700">dari resep</span> : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <span className={cn("font-semibold", p.stockQty <= 0 ? "text-rose-600" : p.stockQty <= p.minStock ? "text-orange-dark" : "text-ink")}>{p.stockQty} {p.unit}</span>
                        <span className="block text-[10px] text-ink-soft">min {p.minStock}</span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col items-start gap-1">
                          <Badge tone={p.isActive ? "green" : "gray"}>{p.isActive ? "Aktif" : "Nonaktif"}</Badge>
                          {!p.isAvailable ? <Badge tone="red">Tidak tersedia</Badge> : !p.trackStock || p.stockQty > 0 ? <Badge tone="teal">Tersedia</Badge> : <Badge tone="orange">Stok habis</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Link href={`/admin/products/${p.id}/recipe`} className="btn btn-outline btn-sm" title="Resep & HPP"><ChefHat className="h-3.5 w-3.5" /> Resep</Link>
                          <button type="button" onClick={() => openEdit(p)} className="btn btn-outline btn-sm" title="Edit"><Pencil className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => setDeleteTarget(p)} className="btn btn-ghost btn-sm !text-rose-600 hover:!bg-rose-50" title="Hapus"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile */}
            <div className="grid gap-3 sm:grid-cols-2 xl:hidden">
              {products.map((p) => (
                <div key={p.id} className="card p-3.5">
                  <div className="flex gap-3">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-cream">
                      {p.imageUrl ? (
                         
                        <img src={p.imageUrl} alt={p.name} className="h-full w-full object-cover" />
                      ) : <div className="flex h-full w-full items-center justify-center text-2xl">🍲</div>}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-ink">{p.name}</p>
                      <p className="text-[11px] text-ink-soft">{p.categoryName} · SKU {p.sku}</p>
                      <p className="mt-1 font-semibold text-maroon">{formatRupiah(p.effectivePrice)} <span className="text-[11px] font-normal text-ink-soft">· stok {p.stockQty} {p.unit}</span></p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <Badge tone={p.isActive ? "green" : "gray"}>{p.isActive ? "Aktif" : "Nonaktif"}</Badge>
                        {!p.isAvailable || (p.trackStock && p.stockQty <= 0) ? <Badge tone="red">Habis</Badge> : null}
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Link href={`/admin/products/${p.id}/recipe`} className="btn btn-outline btn-sm flex-1"><ChefHat className="h-3.5 w-3.5" /> Resep</Link>
                    <button type="button" onClick={() => openEdit(p)} className="btn btn-outline btn-sm flex-1"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                    <button type="button" onClick={() => setDeleteTarget(p)} className="btn btn-ghost btn-sm !text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-soft">{products.length} produk ditampilkan.</p>
          </>
        )}
      </div>

      {/* Modal form */}
      <Modal
        open={modalOpen} onClose={() => setModalOpen(false)} size="xl"
        title={editingId ? "Edit Produk" : "Tambah Produk"} description="Foto, harga, varian, dan pengelolaan stok produk."
        footer={
          <>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setModalOpen(false)}>Batal</button>
            <button type="submit" form="product-form" disabled={saving || uploading} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : editingId ? "Simpan Perubahan" : "Tambah Produk"}</button>
          </>
        }
      >
        <form id="product-form" onSubmit={submit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="label">Nama produk</label>
              <input value={form.name} onChange={(e) => set("name", e.target.value)} className="field" placeholder="Contoh: Ayam Goreng" required />
            </div>
            <div>
              <label className="label">Kategori</label>
              <select value={form.categoryId} onChange={(e) => set("categoryId", e.target.value)} className="field">
                <option value="">— Pilih kategori —</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}{c.isActive ? "" : " (nonaktif)"}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Satuan</label>
              <select value={form.unitId} onChange={(e) => set("unitId", e.target.value)} className="field">
                <option value="">— Tanpa satuan —</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.symbol})</option>)}
              </select>
            </div>
            <div>
              <label className="label">SKU <span className="font-normal text-ink-soft/70">(kosongkan untuk otomatis)</span></label>
              <input value={form.sku} onChange={(e) => set("sku", e.target.value)} className="field" placeholder="MG-006" />
            </div>
            <div>
              <label className="label">Barcode <span className="font-normal text-ink-soft/70">(opsional)</span></label>
              <input value={form.barcode} onChange={(e) => set("barcode", e.target.value)} className="field" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Deskripsi</label>
              <textarea value={form.description} onChange={(e) => set("description", e.target.value)} className="field min-h-[76px]" placeholder="Deskripsi menu yang tampil di halaman produk..." />
            </div>
          </div>

          <div>
            <p className="label">Foto produk <span className="font-normal text-ink-soft/70">(maks 8, foto pertama jadi utama)</span></p>
            <div className="flex flex-wrap gap-2.5">
              {form.imageUrls.map((url, idx) => (
                <div key={`${url}-${idx}`} className="relative h-20 w-20 overflow-hidden rounded-xl border border-line bg-cream">
                  { }
                  <img src={url} alt={`Foto ${idx + 1}`} className="h-full w-full object-cover" />
                  <button type="button" onClick={() => set("imageUrls", form.imageUrls.filter((_, i) => i !== idx))} className="absolute right-1 top-1 rounded-full bg-black/60 p-0.5 text-white" aria-label="Hapus foto"><X className="h-3 w-3" /></button>
                  {idx === 0 ? <span className="absolute bottom-0 left-0 right-0 bg-maroon/85 py-0.5 text-center text-[9px] font-bold text-white">Utama</span> : null}
                </div>
              ))}
              <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line bg-cream/50 text-ink-soft transition hover:border-orange hover:text-orange-dark">
                <ImagePlus className="h-5 w-5" />
                <span className="text-[10px] font-semibold">{uploading ? "Mengunggah..." : "Pilih foto"}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple className="hidden" onChange={(e) => void onUpload(e.target.files)} disabled={uploading} />
              </label>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Harga modal (Rp)</label>
              <input type="number" min={0} value={form.priceCost} onChange={(e) => set("priceCost", e.target.value)} className="field" />
              <p className="mt-1 text-[10px] text-ink-soft">Otomatis diperbarui dari resep bila resep diisi.</p>
            </div>
            <div>
              <label className="label">Harga jual (Rp)</label>
              <input type="number" min={0} value={form.priceSell} onChange={(e) => set("priceSell", e.target.value)} className="field" required />
            </div>
            <div>
              <label className="label">Harga promo (Rp) <span className="font-normal text-ink-soft/70">(opsional)</span></label>
              <input type="number" min={0} value={form.pricePromo} onChange={(e) => set("pricePromo", e.target.value)} className="field" placeholder="Kosongkan bila tidak promo" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Estimasi persiapan (menit)</label>
              <input type="number" min={1} max={360} value={form.prepTimeMinutes} onChange={(e) => set("prepTimeMinutes", e.target.value)} className="field" />
            </div>
            <div>
              <label className="label">Minimum stok</label>
              <input type="number" min={0} value={form.minStock} onChange={(e) => set("minStock", e.target.value)} className="field" />
            </div>
            {!editingId ? (
              <div>
                <label className="label">Stok awal</label>
                <input type="number" min={0} value={form.initialStock} onChange={(e) => set("initialStock", e.target.value)} className="field" />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-2xl bg-cream/60 px-4 py-3 text-sm">
            {[
              ["trackStock", "Kelola stok (kurangi otomatis saat penjualan)"],
              ["isAvailable", "Tersedia untuk dipesan"],
              ["isActive", "Aktif di katalog"],
              ["isFeatured", "Tampilkan sebagai favorit di beranda"],
            ].map(([key, label]) => (
              <label key={key} className="inline-flex items-center gap-2 text-ink">
                <input type="checkbox" checked={form[key as "trackStock"]} onChange={(e) => set(key as "trackStock", e.target.checked)} className="h-4 w-4 accent-[#7b232b]" /> {label}
              </label>
            ))}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <p className="label">Varian produk <span className="font-normal text-ink-soft/70">(opsional — harga tambahan per varian)</span></p>
              <button type="button" onClick={addVariant} className="btn btn-outline btn-sm"><Plus className="h-3.5 w-3.5" /> Varian</button>
            </div>
            <div className="mt-2 space-y-2">
              {form.variants.map((v, idx) => (
                <div key={idx} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white p-2.5">
                  <input value={v.name} onChange={(e) => updateVariant(idx, { name: e.target.value })} className="field !w-40 !py-1.5 text-[13px]" placeholder="Nama varian" />
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-ink-soft">+ Rp</span>
                    <input type="number" min={0} value={v.priceDelta} onChange={(e) => updateVariant(idx, { priceDelta: e.target.value })} className="field !w-28 !py-1.5 text-[13px]" />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs text-ink-soft">
                    <input type="radio" name="default-variant" checked={v.isDefault} onChange={() => updateVariant(idx, { isDefault: true })} className="accent-[#7b232b]" /> Utama
                  </label>
                  <button type="button" onClick={() => removeVariant(idx)} className="ml-auto rounded-full p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus varian"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {form.variants.length === 0 ? <p className="text-xs text-ink-soft">Tanpa varian — produk dijual dengan satu harga.</p> : null}
            </div>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus produk?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDelete}>Hapus Produk</button></>}
      >
        <p className="text-sm text-ink-soft">Produk <strong className="text-ink">{deleteTarget?.name}</strong> akan dihapus dari katalog (soft delete). Riwayat pesanan lama tetap tersimpan.</p>
      </Modal>
    </div>
  );
}
