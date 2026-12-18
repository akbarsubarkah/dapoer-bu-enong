"use client";

import { useState } from "react";
import { Pencil, Plus, TicketPercent, Trash2 } from "lucide-react";
import { apiFetch, errorMessage, formatApiDate } from "@/lib/client";
import { formatRupiah, toNum } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";

type VoucherRow = {
  id: string; code: string; name: string; description: string | null; discountType: "PERCENTAGE" | "FIXED";
  discountValue: number; minPurchase: number; maxDiscount: number | null; quota: number | null; usedCount: number;
  startsAt: string | null; expiresAt: string | null; isActive: boolean; usageCount: number;
};
type FormState = {
  code: string; name: string; description: string; discountType: "PERCENTAGE" | "FIXED"; discountValue: string;
  minPurchase: string; maxDiscount: string; quota: string; startsAt: string; expiresAt: string; isActive: boolean;
};
const emptyForm: FormState = { code: "", name: "", description: "", discountType: "PERCENTAGE", discountValue: "10", minPurchase: "0", maxDiscount: "", quota: "", startsAt: "", expiresAt: "", isActive: true };

function dateInput(iso: string | null) { return iso ? iso.slice(0, 10) : ""; }

export function PromosView({ initial }: { initial: VoucherRow[] }) {
  const [rows, setRows] = useState(initial);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VoucherRow | null>(null);

  const load = async () => { try { setRows(await apiFetch<VoucherRow[]>("/api/v1/vouchers")); } catch (e) { toast(errorMessage(e), "error"); } };

  const openCreate = () => { setEditId(null); setForm(emptyForm); setOpen(true); };
  const openEdit = (v: VoucherRow) => {
    setEditId(v.id);
    setForm({
      code: v.code, name: v.name, description: v.description || "", discountType: v.discountType, discountValue: String(v.discountValue),
      minPurchase: String(v.minPurchase), maxDiscount: v.maxDiscount !== null && v.maxDiscount !== undefined ? String(v.maxDiscount) : "",
      quota: v.quota !== null && v.quota !== undefined ? String(v.quota) : "", startsAt: dateInput(v.startsAt), expiresAt: dateInput(v.expiresAt), isActive: v.isActive,
    });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.code.trim().length < 3) { toast("Kode voucher minimal 3 karakter.", "error"); return; }
    if (!(Number(form.discountValue) > 0)) { toast("Nilai diskon harus lebih dari 0.", "error"); return; }
    if (form.discountType === "PERCENTAGE" && Number(form.discountValue) > 100) { toast("Diskon persen maksimal 100.", "error"); return; }
    setSaving(true);
    const payload: Record<string, unknown> = {
      code: form.code.trim().toUpperCase(), name: form.name.trim(), description: form.description.trim(),
      discountType: form.discountType, discountValue: Number(form.discountValue), minPurchase: Number(form.minPurchase) || 0,
      maxDiscount: form.discountType === "PERCENTAGE" && form.maxDiscount.trim() ? Number(form.maxDiscount) : null,
      quota: form.quota.trim() ? Number(form.quota) : null,
      startsAt: form.startsAt || null, expiresAt: form.expiresAt || null, isActive: form.isActive,
    };
    try {
      if (editId) await apiFetch(`/api/v1/vouchers/${editId}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/vouchers", { method: "POST", json: payload });
      toast(editId ? "Voucher diperbarui" : "Voucher ditambahkan", "success");
      setOpen(false);
      await load();
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiFetch(`/api/v1/vouchers/${deleteTarget.id}`, { method: "DELETE" });
      toast("Voucher dihapus/nonaktif", "success");
      setDeleteTarget(null);
      await load();
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  const now = Date.now();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Promosi</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Kelola voucher diskon persen atau nominal dengan kuota dan masa berlaku.</p>
        </div>
        <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Voucher</button>
      </div>

      <div className="mt-5">
        {rows.length === 0 ? (
          <EmptyState icon={<TicketPercent className="h-8 w-8" />} title="Belum ada voucher" description="Buat kode promo untuk menarik pelanggan." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Tambah Voucher</button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((v) => {
              const expired = v.expiresAt ? new Date(v.expiresAt).getTime() < now : false;
              const notStarted = v.startsAt ? new Date(v.startsAt).getTime() > now : false;
              const quotaFull = v.quota !== null && v.usedCount >= v.quota;
              const statusLabel = !v.isActive ? "Nonaktif" : expired ? "Kedaluwarsa" : notStarted ? "Belum berlaku" : quotaFull ? "Kuota habis" : "Aktif";
              const tone = statusLabel === "Aktif" ? "green" : statusLabel === "Belum berlaku" ? "blue" : statusLabel === "Nonaktif" ? "gray" : "red";
              return (
                <div key={v.id} className="card relative overflow-hidden p-4">
                  <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-orange/10" />
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xl font-black tracking-wider text-maroon">{v.code}</p>
                      <p className="text-sm font-semibold text-ink">{v.name}</p>
                    </div>
                    <Badge tone={tone}>{statusLabel}</Badge>
                  </div>
                  {v.description ? <p className="mt-1.5 text-xs text-ink-soft">{v.description}</p> : null}
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-ink-soft">
                    <p>Diskon: <strong className="text-ink">{v.discountType === "PERCENTAGE" ? `${toNum(v.discountValue)}%` : formatRupiah(v.discountValue)}</strong>{v.maxDiscount ? ` (maks ${formatRupiah(v.maxDiscount)})` : ""}</p>
                    <p>Min. belanja: <strong className="text-ink">{formatRupiah(v.minPurchase)}</strong></p>
                    <p>Kuota: <strong className="text-ink">{v.quota ?? "∞"}</strong> · terpakai {v.usedCount}</p>
                    <p>Periode: <strong className="text-ink">{v.startsAt ? formatApiDate(v.startsAt).split(",")[0] : "kapan saja"} – {v.expiresAt ? formatApiDate(v.expiresAt).split(",")[0] : "tanpa batas"}</strong></p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5">
                    <span className="text-[11px] text-ink-soft">{v.usageCount} pemakaian tercatat</span>
                    <div className="flex gap-1">
                      <button type="button" onClick={() => openEdit(v)} className="rounded-full p-1.5 text-ink-soft hover:bg-cream hover:text-maroon" aria-label="Edit voucher"><Pencil className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => setDeleteTarget(v)} className="rounded-full p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus voucher"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Edit Voucher" : "Tambah Voucher"} size="lg"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setOpen(false)}>Batal</button><button type="submit" form="voucher-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan Voucher"}</button></>}
      >
        <form id="voucher-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Kode voucher</label>
            <input value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} className="field uppercase" placeholder="HEMAT10" required />
          </div>
          <div>
            <label className="label">Nama promo</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" placeholder="Hemat 10%" required />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Deskripsi</label>
            <input value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} className="field" placeholder="Tampil di halaman promo & keranjang" />
          </div>
          <div>
            <label className="label">Tipe diskon</label>
            <select value={form.discountType} onChange={(e) => setForm((f) => ({ ...f, discountType: e.target.value as "PERCENTAGE" | "FIXED" }))} className="field">
              <option value="PERCENTAGE">Persen (%)</option>
              <option value="FIXED">Nominal (Rp)</option>
            </select>
          </div>
          <div>
            <label className="label">Nilai diskon {form.discountType === "PERCENTAGE" ? "(%)" : "(Rp)"}</label>
            <input type="number" min="0" value={form.discountValue} onChange={(e) => setForm((f) => ({ ...f, discountValue: e.target.value }))} className="field" required />
          </div>
          <div>
            <label className="label">Minimal belanja (Rp)</label>
            <input type="number" min="0" value={form.minPurchase} onChange={(e) => setForm((f) => ({ ...f, minPurchase: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Maksimal diskon (Rp) <span className="font-normal text-ink-soft/70">(khusus persen)</span></label>
            <input type="number" min="0" value={form.maxDiscount} onChange={(e) => setForm((f) => ({ ...f, maxDiscount: e.target.value }))} className="field" disabled={form.discountType !== "PERCENTAGE"} placeholder="Opsional" />
          </div>
          <div>
            <label className="label">Kuota pemakaian</label>
            <input type="number" min="1" value={form.quota} onChange={(e) => setForm((f) => ({ ...f, quota: e.target.value }))} className="field" placeholder="Kosongkan = tanpa batas" />
          </div>
          <div>
            <label className="label">Berlaku mulai <span className="font-normal text-ink-soft/70">(opsional)</span></label>
            <input type="date" value={form.startsAt} onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))} className="field" />
          </div>
          <div>
            <label className="label">Berlaku sampai <span className="font-normal text-ink-soft/70">(opsional)</span></label>
            <input type="date" value={form.expiresAt} onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))} className="field" />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="h-4 w-4 accent-[#7b232b]" /> Voucher aktif
          </label>
        </form>
      </Modal>

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Hapus voucher?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteTarget(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDelete}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">Voucher <strong className="text-ink">{deleteTarget?.code}</strong> akan dihapus. Jika sudah pernah dipakai, voucher hanya dinonaktifkan agar riwayat pemakaian tetap tersimpan.</p>
      </Modal>
    </div>
  );
}
