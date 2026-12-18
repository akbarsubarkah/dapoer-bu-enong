"use client";

import { useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { apiFetch, errorMessage, uploadFile } from "@/lib/client";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";

type CategoryRow = { id: string; name: string; slug: string; description: string | null; imageUrl: string | null; sortOrder: number; isActive: boolean; productCount: number };
type FormState = { name: string; description: string; imageUrl: string; sortOrder: string; isActive: boolean };

export function CategoriesView({ initial }: { initial: CategoryRow[] }) {
  const [rows, setRows] = useState<CategoryRow[]>(initial);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({ name: "", description: "", imageUrl: "", sortOrder: "0", isActive: true });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoryRow | null>(null);

  const load = async () => {
    try { setRows(await apiFetch<CategoryRow[]>("/api/v1/categories?all=1")); } catch (e) { toast(errorMessage(e), "error"); }
  };

  const openCreate = () => { setEditingId(null); setForm({ name: "", description: "", imageUrl: "", sortOrder: "0", isActive: true }); setModalOpen(true); };
  const openEdit = (c: CategoryRow) => {
    setEditingId(c.id);
    setForm({ name: c.name, description: c.description || "", imageUrl: c.imageUrl || "", sortOrder: String(c.sortOrder), isActive: c.isActive });
    setModalOpen(true);
  };

  const onUpload = async (file: File | null) => {
    if (!file) return;
    setUploading(true);
    try {
      const up = await uploadFile(file, "category");
      setForm((f) => ({ ...f, imageUrl: up.url }));
      toast("Gambar kategori diunggah", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setUploading(false); }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { toast("Nama kategori minimal 2 karakter.", "error"); return; }
    setSaving(true);
    const payload = { name: form.name.trim(), description: form.description.trim(), imageUrl: form.imageUrl.trim() || null, sortOrder: Number(form.sortOrder) || 0, isActive: form.isActive };
    try {
      if (editingId) await apiFetch(`/api/v1/categories/${editingId}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/categories", { method: "POST", json: payload });
      toast(editingId ? "Kategori diperbarui" : "Kategori ditambahkan", "success");
      setModalOpen(false);
      await load();
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/categories/${deleteTarget.id}`, { method: "DELETE" });
      toast("Kategori dihapus", "success");
      setDeleteTarget(null);
      await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Kategori</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Kelompokkan menu agar pelanggan mudah menjelajah katalog.</p>
        </div>
        <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Kategori</button>
      </div>

      <div className="mt-5">
        {rows.length === 0 ? (
          <EmptyState title="Belum ada kategori" description="Buat kategori pertama untuk mengelompokkan produk." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Tambah Kategori</button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((c) => (
              <div key={c.id} className="card flex gap-3.5 p-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-cream">
                  {c.imageUrl ? (
                     
                    <img src={c.imageUrl} alt={c.name} className="h-full w-full object-cover" />
                  ) : <div className="flex h-full w-full items-center justify-center text-2xl">🍽️</div>}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-ink">{c.name}</p>
                      <p className="text-[11px] text-ink-soft">/{c.slug} · urutan {c.sortOrder}</p>
                    </div>
                    <Badge tone={c.isActive ? "green" : "gray"}>{c.isActive ? "Aktif" : "Nonaktif"}</Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-ink-soft">{c.description || "Tanpa deskripsi"}</p>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-maroon">{c.productCount} produk</span>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openEdit(c)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-cream hover:text-maroon" aria-label="Edit kategori"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => setDeleteTarget(c)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus kategori"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? "Edit Kategori" : "Tambah Kategori"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setModalOpen(false)}>Batal</button><button type="submit" form="cat-form" disabled={saving || uploading} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan"}</button></>}
      >
        <form id="cat-form" onSubmit={submit} className="space-y-4">
          <div>
            <label className="label">Nama kategori</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" placeholder="Contoh: Makanan Siap Saji" required />
          </div>
          <div>
            <label className="label">Deskripsi</label>
            <textarea value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="field min-h-[70px]" placeholder="Deskripsi singkat kategori" />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
            <div>
              <label className="label">Gambar kategori</label>
              <div className="flex items-center gap-2.5">
                {form.imageUrl ? (
                  <div className="h-14 w-14 overflow-hidden rounded-xl border border-line bg-cream">
                    { }
                    <img src={form.imageUrl} alt="Preview" className="h-full w-full object-cover" />
                  </div>
                ) : null}
                <label className="btn btn-outline btn-sm cursor-pointer">
                  <ImagePlus className="h-3.5 w-3.5" /> {uploading ? "Mengunggah..." : "Unggah"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0] || null)} />
                </label>
                {form.imageUrl ? <button type="button" onClick={() => setForm((f) => ({ ...f, imageUrl: "" }))} className="text-xs text-rose-600 hover:underline">Hapus</button> : null}
              </div>
            </div>
            <div>
              <label className="label">Urutan</label>
              <input type="number" min={0} value={form.sortOrder} onChange={(e) => setForm((f) => ({ ...f, sortOrder: e.target.value }))} className="field" />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="h-4 w-4 accent-[#7b232b]" /> Tampilkan kategori di toko
          </label>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus kategori?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDelete} disabled={(deleteTarget?.productCount || 0) > 0}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">
          Kategori <strong className="text-ink">{deleteTarget?.name}</strong> akan dihapus.
          {(deleteTarget?.productCount || 0) > 0 ? <> Kategori ini masih memiliki <strong className="text-ink">{deleteTarget?.productCount} produk</strong>. Pindahkan produk ke kategori lain terlebih dahulu.</> : null}
        </p>
      </Modal>
    </div>
  );
}
