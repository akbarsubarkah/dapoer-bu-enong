"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, Pencil, Plus, RefreshCw, Search } from "lucide-react";
import { apiFetch, apiRequest, errorMessage, formatApiDate } from "@/lib/client";
import { formatRupiah } from "@/lib/format";
import { ORDER_STATUS_META, PAYMENT_STATUS_META } from "@/lib/constants";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel, Pagination, TableSkeleton } from "./shared";

type CustomerRow = {
  id: string; name: string; phone: string; email: string | null; notes: string | null; isActive: boolean; createdAt: string;
  user: { id: string; email: string; role: string; lastLoginAt: string | null } | null;
  addresses: { id: string; label: string; address: string; kecamatan: string; isDefault: boolean }[];
  _count: { orders: number };
};
type CustomerDetail = Omit<CustomerRow, "addresses"> & {
  addresses: { id: string; label: string; recipientName: string; phone: string; address: string; kecamatan: string; village: string | null; landmark: string | null; isDefault: boolean }[];
  orders: { id: string; orderNumber: string; status: keyof typeof ORDER_STATUS_META; total: number; createdAt: string; paymentStatus: keyof typeof PAYMENT_STATUS_META }[];
};

const emptyForm = { name: "", phone: "", email: "", notes: "", isActive: true };

export function CustomersView() {
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => { setQ(search); setPage(1); }, 350);
    return () => { if (debounce.current) clearTimeout(debounce.current); };
  }, [search]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: "15" });
      if (q.trim()) qs.set("search", q.trim());
      const res = await apiRequest<CustomerRow[]>(`/api/v1/customers?${qs.toString()}`);
      setRows(res.data);
      setMeta(res.meta as never);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, [q, page]);

  useEffect(() => { void load(); }, [load, tick]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setDetail({ id, name: "", phone: "", email: null, notes: null, isActive: true, createdAt: "", user: null, addresses: [], _count: { orders: 0 }, orders: [] });
    try { setDetail(await apiFetch<CustomerDetail>(`/api/v1/customers/${id}`)); } catch (e) { toast(errorMessage(e), "error"); setDetail(null); } finally { setDetailLoading(false); }
  };

  const openCreate = () => { setEditId(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (c: { id: string; name: string; phone: string; email: string | null; notes: string | null; isActive: boolean }) => {
    setEditId(c.id);
    setForm({ name: c.name, phone: c.phone, email: c.email || "", notes: c.notes || "", isActive: c.isActive });
    setFormOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { toast("Nama minimal 2 karakter.", "error"); return; }
    if (form.phone.replace(/[^0-9]/g, "").length < 9) { toast("Nomor WhatsApp tidak valid.", "error"); return; }
    setSaving(true);
    const payload = { name: form.name.trim(), phone: form.phone.trim(), email: form.email.trim() || null, notes: form.notes.trim(), isActive: form.isActive };
    try {
      if (editId) await apiFetch(`/api/v1/customers/${editId}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/customers", { method: "POST", json: payload });
      toast(editId ? "Pelanggan diperbarui" : "Pelanggan ditambahkan", "success");
      setFormOpen(false);
      setTick((t) => t + 1);
      if (detail && editId === detail.id) void openDetail(detail.id);
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Pelanggan</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Database pelanggan online &amp; POS beserta alamat dan riwayat pesanan.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setTick((t) => t + 1)} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Refresh</button>
          <button type="button" onClick={openCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Pelanggan</button>
        </div>
      </div>

      <div className="card mt-5 p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cari nama, nomor WhatsApp, atau email..." className="field !py-2 !pl-9 text-[13px]" />
        </div>
      </div>

      <div className="mt-4">
        {loading ? <TableSkeleton rows={5} /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : rows.length === 0 ? (
          <EmptyState title="Belum ada pelanggan" description="Pelanggan akan tercatat otomatis saat mereka memesan, atau tambahkan manual." action={<button type="button" onClick={openCreate} className="btn btn-maroon btn-sm">Tambah Pelanggan</button>} />
        ) : (
          <>
            <div className="card hidden overflow-x-auto lg:block">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-line bg-cream/50 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Pelanggan</th>
                    <th className="px-4 py-3 font-semibold">Kontak</th>
                    <th className="px-4 py-3 font-semibold">Alamat</th>
                    <th className="px-4 py-3 text-right font-semibold">Pesanan</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((c) => (
                    <tr key={c.id} className="hover:bg-cream/25">
                      <td className="px-4 py-3">
                        <p className="font-bold text-ink">{c.name}</p>
                        <p className="text-[11px] text-ink-soft">Sejak {formatApiDate(c.createdAt)}{c.user ? " · Akun terdaftar" : " · Tamu"}</p>
                      </td>
                      <td className="px-4 py-3"><p className="text-ink">{c.phone}</p><p className="text-[11px] text-ink-soft">{c.email || "-"}</p></td>
                      <td className="max-w-[220px] px-4 py-3 text-xs text-ink-soft">{c.addresses.length > 0 ? `${c.addresses.length} alamat · ${c.addresses[0].kecamatan}` : "-"}</td>
                      <td className="px-4 py-3 text-right font-semibold text-ink">{c._count.orders}</td>
                      <td className="px-4 py-3"><Badge tone={c.isActive ? "green" : "gray"}>{c.isActive ? "Aktif" : "Nonaktif"}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => void openDetail(c.id)} className="btn btn-outline btn-sm"><Eye className="h-3.5 w-3.5" /> Detail</button>
                          <button type="button" onClick={() => openEdit(c)} className="btn btn-outline btn-sm"><Pencil className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
              {rows.map((c) => (
                <div key={c.id} className="card p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div><p className="font-bold text-ink">{c.name}</p><p className="text-xs text-ink-soft">{c.phone} · {c.email || "-"}</p></div>
                    <Badge tone={c.isActive ? "green" : "gray"}>{c.isActive ? "Aktif" : "Nonaktif"}</Badge>
                  </div>
                  <p className="mt-2 text-xs text-ink-soft">{c._count.orders} pesanan · {c.addresses.length} alamat</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => void openDetail(c.id)} className="btn btn-outline btn-sm flex-1">Detail</button>
                    <button type="button" onClick={() => openEdit(c)} className="btn btn-outline btn-sm flex-1">Edit</button>
                  </div>
                </div>
              ))}
            </div>
            <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onChange={setPage} />
          </>
        )}
      </div>

      {/* Detail pelanggan */}
      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={detailLoading ? "Memuat..." : detail?.name || "Detail Pelanggan"} size="lg"
        footer={detail && !detailLoading ? <button type="button" onClick={() => openEdit({ id: detail.id, name: detail.name, phone: detail.phone, email: detail.email, notes: detail.notes, isActive: detail.isActive })} className="btn btn-maroon btn-sm"><Pencil className="h-3.5 w-3.5" /> Edit Pelanggan</button> : null}
      >
        {detailLoading || !detail ? <div className="space-y-3"><div className="skeleton h-16" /><div className="skeleton h-24" /></div> : (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-2xl bg-cream/60 p-4 text-sm sm:grid-cols-2">
              <p className="text-ink-soft">WhatsApp: <strong className="text-ink">{detail.phone}</strong></p>
              <p className="text-ink-soft">Email: <strong className="text-ink">{detail.email || "-"}</strong></p>
              <p className="text-ink-soft">Tipe: <strong className="text-ink">{detail.user ? `Akun (${detail.user.email})` : "Tamu / manual"}</strong></p>
              <p className="text-ink-soft">Status: <strong className="text-ink">{detail.isActive ? "Aktif" : "Nonaktif"}</strong></p>
              {detail.notes ? <p className="text-ink-soft sm:col-span-2">Catatan: <strong className="text-ink">{detail.notes}</strong></p> : null}
            </div>
            <div>
              <p className="label">Alamat tersimpan ({detail.addresses.length})</p>
              {detail.addresses.length === 0 ? <p className="text-xs text-ink-soft">Belum ada alamat tersimpan.</p> : (
                <ul className="space-y-2">
                  {detail.addresses.map((a) => (
                    <li key={a.id} className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs">
                      <p className="font-bold text-ink">{a.label} {a.isDefault ? <Badge tone="maroon" className="ml-1">Utama</Badge> : null}</p>
                      <p className="mt-0.5 text-ink-soft">{a.recipientName} · {a.phone}</p>
                      <p className="text-ink-soft">{a.address}{a.village ? `, ${a.village}` : ""}, Kec. {a.kecamatan}{a.landmark ? ` · ${a.landmark}` : ""}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="label">Pesanan terbaru ({detail.orders.length})</p>
              {detail.orders.length === 0 ? <p className="text-xs text-ink-soft">Belum ada pesanan.</p> : (
                <ul className="divide-y divide-line rounded-xl border border-line bg-white">
                  {detail.orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs">
                      <Link href={`/admin/orders/${o.id}`} className="font-mono font-bold text-maroon hover:underline">{o.orderNumber}</Link>
                      <span className="text-ink-soft">{formatApiDate(o.createdAt)}</span>
                      <span className="flex items-center gap-1.5">
                        <Badge tone={ORDER_STATUS_META[o.status].tone}>{ORDER_STATUS_META[o.status].short}</Badge>
                        <span className="font-semibold text-ink">{formatRupiah(o.total)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Form pelanggan */}
      <Modal open={formOpen} onClose={() => setFormOpen(false)} title={editId ? "Edit Pelanggan" : "Tambah Pelanggan"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setFormOpen(false)}>Batal</button><button type="submit" form="cust-form" disabled={saving} className="btn btn-maroon btn-sm">{saving ? "Menyimpan..." : "Simpan"}</button></>}
      >
        <form id="cust-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="label">Nama lengkap</label>
            <input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="field" required />
          </div>
          <div>
            <label className="label">Nomor WhatsApp</label>
            <input value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="field" inputMode="tel" required />
          </div>
          <div>
            <label className="label">Email (opsional)</label>
            <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Catatan</label>
            <textarea value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="field min-h-[64px]" placeholder="Contoh: pelanggan langganan, alamat detail..." />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="h-4 w-4 accent-[#7b232b]" /> Pelanggan aktif
          </label>
        </form>
      </Modal>
    </div>
  );
}
