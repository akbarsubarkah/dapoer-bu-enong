"use client";

import { useState } from "react";
import { Pencil, Phone, Plus, Trash2 } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/client";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";

type SupplierRow = { id: string; name: string; contactName: string | null; phone: string | null; address: string | null; notes: string | null; isActive: boolean; purchaseCount: number };
const emptyForm = { name: "", contactName: "", phone: "", address: "", notes: "", isActive: true };

export function SuppliersView({ initial }: { initial: SupplierRow[] }) {
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SupplierRow | null>(null);

  const load = async () => { try { setRows(await apiFetch<SupplierRow[]>("/api/v1/suppliers")); } catch (e) { toast(errorMessage(e), "error"); } };

  const openCreate = () => { setEditId(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (s: SupplierRow) => {
    setEditId(s.id);
    setForm({ name: s.name, contactName: s.contactName || "", phone: s.phone || "", address: s.address || "", notes: s.notes || "", isActive: s.isActive });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { toast("Nama supplier minimal 2 karakter.", "error"); return; }
    setSaving(true);
    const payload = { name: form.name.trim(), contactName: form.contactName.trim() || null, phone: form.phone.trim() || null, address: form.address.trim() || null, notes: form.notes.trim() || null, isActive: form.isActive };
    try {
      if (editId) await apiFetch(`/api/v1/suppliers/${editId}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/suppliers", { method: "POST", json: payload });
      toast(editId ? "Supplier diperbarui" : "Supplier ditambahkan", "success");
      setOpen(false);
      await load();
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/suppliers/${deleteTarget.id}`, { method: "DELETE" });
      toast("Supplier dihapus", "success");
      setDeleteTarget(null);
      await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Supplier</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Daftar pemasok bahan baku untuk pembelian dapur.</p>
        </div>
        <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Supplier</button>
      </div>

      <div className="mt-5">
        {rows.length === 0 ? (
          <EmptyState title="Belum ada supplier" description="Tambahkan supplier agar pembelian bahan baku tercatat rapi." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Tambah Supplier</button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((s) => (
              <div key={s.id} className="card p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-ink">{s.name}</p>
                    <p className="text-xs text-ink-soft">{s.contactName || "Tanpa kontak"} {s.phone ? <span className="inline-flex items-center gap-1">· <Phone className="h-3 w-3" /> {s.phone}</span> : null}</p>
                  </div>
                  <Badge tone={s.isActive ? "green" : "gray"}>{s.isActive ? "Aktif" : "Nonaktif"}</Badge>
                </div>
                {s.address ? <p className="mt-2 text-xs leading-relaxed text-ink-soft">{s.address}</p> : null}
                {s.notes ? <p className="mt-1 text-xs text-ink-soft italic">{s.notes}</p> : null}
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-maroon">{s.purchaseCount} pembelian</span>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => openEdit(s)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-cream hover:text-maroon" aria-label="Edit supplier"><Pencil className="h-3.5 w-3.5" /></button>
                    <button type="button" onClick={() => setDeleteTarget(s)} className="rounded-full p-1.5 text-ink-soft transition hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus supplier"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Edit Supplier" : "Tambah Supplier"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Batal</button><button type="submit" form="supplier-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan"}</button></>}
      >
        <form id="supplier-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Nama supplier</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" required />
          </div>
          <div>
            <label className="label">Nama kontak</label>
            <input value={form.contactName} onChange={(e) => setForm((f) => ({ ...f, contactName: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Nomor telepon</label>
            <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="field" inputMode="tel" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Alamat</label>
            <input value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} className="field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Catatan</label>
            <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="field min-h-[64px]" />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="h-4 w-4 accent-[#7b232b]" /> Supplier aktif
          </label>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus supplier?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDelete}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">Supplier <strong className="text-ink">{deleteTarget?.name}</strong> akan dihapus dari daftar. Riwayat pembelian lama tetap tersimpan.</p>
      </Modal>
    </div>
  );
}
