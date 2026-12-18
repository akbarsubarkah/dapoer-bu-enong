"use client";

import { useCallback, useEffect, useState } from "react";
import { Clock, ImagePlus, MapPin, Pencil, Plus, RefreshCw, Save, Store, Trash2, Wallet, X, Users } from "lucide-react";
import { apiFetch, errorMessage, uploadFile } from "@/lib/client";
import { formatRupiah } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/Modal";
import { toast } from "@/components/ui/toast";
import { ErrorPanel } from "./shared";
import { cn } from "@/lib/cn";

type BankAccount = { bankName: string; accountNumber: string; accountHolder: string };
type Zone = {
  id: string; name: string; kecamatan: string; villages: string[]; fee: number; minOrder: number;
  freeDeliveryMin: number | null; isActive: boolean; sortOrder: number;
};
type SettingsData = {
  businessName: string; tagline: string; logoUrl: string | null; bannerUrl: string | null; address: string;
  whatsappNumber: string; contactEmail: string | null; contactPhone: string | null; hoursOpen: string; hoursClose: string;
  storeStatusMode?: "AUTO" | "OPEN" | "CLOSED";
  operatingDays: number[]; holidays: string[]; minOrder: number; deliveryRadiusKm: number | null; cancellationPolicy: string;
  bankAccounts: BankAccount[]; qrisInfo: { enabled: boolean; merchantName: string; imageUrl: string; notes: string };
  socialMedia: { instagram?: string; facebook?: string; tiktok?: string }; zones: Zone[];
};
type ZoneForm = { name: string; kecamatan: string; villagesText: string; fee: string; minOrder: string; freeDeliveryMin: string; isActive: boolean; sortOrder: string };

const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const emptyZone: ZoneForm = { name: "", kecamatan: "Jiput", villagesText: "", fee: "0", minOrder: "0", freeDeliveryMin: "", isActive: true, sortOrder: "0" };

export function SettingsView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState("");
  const [zones, setZones] = useState<Zone[]>([]);
  const [holidayInput, setHolidayInput] = useState("");

  const [form, setForm] = useState({
    businessName: "", tagline: "", logoUrl: "", bannerUrl: "", address: "", whatsappNumber: "", contactEmail: "", contactPhone: "",
    hoursOpen: "08:00", hoursClose: "20:00", storeStatusMode: "AUTO" as "AUTO" | "OPEN" | "CLOSED", operatingDays: [1, 2, 3, 4, 5, 6, 0] as number[], holidays: [] as string[],
    minOrder: "0", deliveryRadiusKm: "", cancellationPolicy: "",
    bankAccounts: [] as BankAccount[], qris: { enabled: false, merchantName: "", imageUrl: "", notes: "" },
    social: { instagram: "", facebook: "", tiktok: "" },
  });

  const [zoneModal, setZoneModal] = useState<{ open: boolean; id: string | null; form: ZoneForm }>({ open: false, id: null, form: emptyZone });
  const [deleteZone, setDeleteZone] = useState<Zone | null>(null);
  const [savingZone, setSavingZone] = useState(false);

  const applyData = (d: SettingsData) => {
    setZones(d.zones);
    setForm({
      businessName: d.businessName, tagline: d.tagline, logoUrl: d.logoUrl || "", bannerUrl: d.bannerUrl || "", address: d.address,
      whatsappNumber: d.whatsappNumber, contactEmail: d.contactEmail || "", contactPhone: d.contactPhone || "", hoursOpen: d.hoursOpen, hoursClose: d.hoursClose,
      storeStatusMode: d.storeStatusMode || "AUTO",
      operatingDays: Array.isArray(d.operatingDays) ? d.operatingDays : [], holidays: Array.isArray(d.holidays) ? d.holidays : [],
      minOrder: String(d.minOrder), deliveryRadiusKm: d.deliveryRadiusKm !== null && d.deliveryRadiusKm !== undefined ? String(d.deliveryRadiusKm) : "",
      cancellationPolicy: d.cancellationPolicy,
      bankAccounts: d.bankAccounts || [], qris: { enabled: Boolean(d.qrisInfo?.enabled), merchantName: d.qrisInfo?.merchantName || "", imageUrl: d.qrisInfo?.imageUrl || "", notes: d.qrisInfo?.notes || "" },
      social: { instagram: d.socialMedia?.instagram || "", facebook: d.socialMedia?.facebook || "", tiktok: d.socialMedia?.tiktok || "" },
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiFetch<SettingsData>("/api/v1/settings");
      applyData(d);
      setError("");
    } catch (e) { setError(errorMessage(e)); } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const onUpload = async (file: File | null, key: "logoUrl" | "bannerUrl" | "qrisImage", prefix: string) => {
    if (!file) return;
    setUploading(key);
    try {
      const up = await uploadFile(file, prefix);
      if (key === "qrisImage") setForm((f) => ({ ...f, qris: { ...f.qris, imageUrl: up.url } }));
      else set(key, up.url);
      toast("Gambar berhasil diunggah. Jangan lupa simpan pengaturan.", "success");
    } catch (e) { toast(errorMessage(e), "error"); } finally { setUploading(""); }
  };

  const toggleDay = (d: number) => {
    setForm((f) => ({ ...f, operatingDays: f.operatingDays.includes(d) ? f.operatingDays.filter((x) => x !== d) : [...f.operatingDays, d] }));
  };

  const addHoliday = () => {
    if (!holidayInput) return;
    if (form.holidays.includes(holidayInput)) { toast("Tanggal libur sudah ada di daftar.", "error"); return; }
    set("holidays", [...form.holidays, holidayInput].sort());
    setHolidayInput("");
  };

  const setBank = (idx: number, patch: Partial<BankAccount>) => set("bankAccounts", form.bankAccounts.map((b, i) => (i === idx ? { ...b, ...patch } : b)));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.businessName.trim().length < 2) { toast("Nama bisnis minimal 2 karakter.", "error"); return; }
    if (form.whatsappNumber.replace(/[^0-9]/g, "").length < 9) { toast("Nomor WhatsApp tidak valid.", "error"); return; }
    if (form.operatingDays.length === 0) { toast("Pilih minimal satu hari operasional.", "error"); return; }
    const dirtyBank = form.bankAccounts.filter((b) => b.bankName.trim() || b.accountNumber.trim() || b.accountHolder.trim());
    if (dirtyBank.some((b) => !b.bankName.trim() || b.accountNumber.trim().length < 4 || b.accountHolder.trim().length < 2)) { toast("Lengkapi data rekening bank atau hapus baris yang kosong.", "error"); return; }
    setSaving(true);
    const payload = {
      businessName: form.businessName.trim(), tagline: form.tagline.trim(), logoUrl: form.logoUrl.trim() || null, bannerUrl: form.bannerUrl.trim() || null,
      address: form.address.trim(), whatsappNumber: form.whatsappNumber.trim(), contactEmail: form.contactEmail.trim() || null, contactPhone: form.contactPhone.trim() || null,
      hoursOpen: form.hoursOpen, hoursClose: form.hoursClose, storeStatusMode: form.storeStatusMode, operatingDays: form.operatingDays, holidays: form.holidays,
      minOrder: Number(form.minOrder) || 0, deliveryRadiusKm: form.deliveryRadiusKm.trim() ? Number(form.deliveryRadiusKm) : null,
      cancellationPolicy: form.cancellationPolicy.trim(), bankAccounts: dirtyBank.map((b) => ({ bankName: b.bankName.trim(), accountNumber: b.accountNumber.trim(), accountHolder: b.accountHolder.trim() })),
      qrisInfo: { enabled: form.qris.enabled, merchantName: form.qris.merchantName.trim(), imageUrl: form.qris.imageUrl.trim(), notes: form.qris.notes.trim() },
      socialMedia: { instagram: form.social.instagram.trim(), facebook: form.social.facebook.trim(), tiktok: form.social.tiktok.trim() },
    };
    try {
      const updated = await apiFetch<Omit<SettingsData, "zones">>("/api/v1/settings", { method: "PATCH", json: payload });
      setForm((f) => ({ ...f, logoUrl: updated.logoUrl || "", bannerUrl: updated.bannerUrl || "", bankAccounts: updated.bankAccounts }));
      toast("Pengaturan bisnis tersimpan. Semua halaman toko langsung mengikuti.", "success");
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSaving(false); }
  };

  const reloadZones = async () => {
    try { const d = await apiFetch<SettingsData>("/api/v1/settings"); setZones(d.zones); } catch { /* ignore */ }
  };

  const openZoneCreate = () => setZoneModal({ open: true, id: null, form: { ...emptyZone, sortOrder: String(zones.length) } });
  const openZoneEdit = (z: Zone) => setZoneModal({
    open: true, id: z.id,
    form: {
      name: z.name, kecamatan: z.kecamatan, villagesText: (z.villages || []).join(", "), fee: String(z.fee), minOrder: String(z.minOrder),
      freeDeliveryMin: z.freeDeliveryMin !== null && z.freeDeliveryMin !== undefined ? String(z.freeDeliveryMin) : "", isActive: z.isActive, sortOrder: String(z.sortOrder),
    },
  });

  const submitZone = async (e: React.FormEvent) => {
    e.preventDefault();
    const f = zoneModal.form;
    if (f.name.trim().length < 2) { toast("Nama zona minimal 2 karakter.", "error"); return; }
    if (f.kecamatan.trim().length < 2) { toast("Kecamatan wajib diisi.", "error"); return; }
    setSavingZone(true);
    const payload = {
      name: f.name.trim(), kecamatan: f.kecamatan.trim(),
      villages: f.villagesText.split(",").map((v) => v.trim()).filter(Boolean),
      fee: Number(f.fee) || 0, minOrder: Number(f.minOrder) || 0,
      freeDeliveryMin: f.freeDeliveryMin.trim() ? Number(f.freeDeliveryMin) : null,
      isActive: f.isActive, sortOrder: Number(f.sortOrder) || 0,
    };
    try {
      if (zoneModal.id) await apiFetch(`/api/v1/delivery-zones/${zoneModal.id}`, { method: "PATCH", json: payload });
      else await apiFetch("/api/v1/delivery-zones", { method: "POST", json: payload });
      toast(zoneModal.id ? "Zona pengiriman diperbarui." : "Zona pengiriman ditambahkan.", "success");
      setZoneModal((m) => ({ ...m, open: false }));
      await reloadZones();
    } catch (err) { toast(errorMessage(err), "error"); } finally { setSavingZone(false); }
  };

  const confirmDeleteZone = async () => {
    if (!deleteZone) return;
    try {
      await apiFetch(`/api/v1/delivery-zones/${deleteZone.id}`, { method: "DELETE" });
      toast("Zona pengiriman dihapus.", "success");
      setDeleteZone(null);
      await reloadZones();
    } catch (e) { toast(errorMessage(e), "error"); }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-20" />
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]"><div className="space-y-4"><div className="skeleton h-64" /><div className="skeleton h-48" /></div><div className="skeleton h-64" /></div>
      </div>
    );
  }
  if (error) return <ErrorPanel message={error} onRetry={() => void load()} />;

  return (
    <form onSubmit={save}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-black text-ink">Pengaturan</h1>
          <p className="mt-0.5 text-sm text-ink-soft">Semua informasi bisnis bersifat dinamis — tidak di-hardcode di frontend.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void load()} className="btn btn-outline btn-sm"><RefreshCw className="h-3.5 w-3.5" /> Muat Ulang</button>
          <button type="submit" disabled={saving} className="btn btn-maroon btn-sm"><Save className="h-3.5 w-3.5" /> {saving ? "Menyimpan..." : "Simpan Pengaturan"}</button>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_330px]">
        <div className="space-y-5">
          {/* Identitas */}
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Store className="h-5 w-5 text-maroon" /> Identitas Bisnis</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Nama usaha</label>
                <input value={form.businessName} onChange={(e) => set("businessName", e.target.value)} className="field" required />
              </div>
              <div>
                <label className="label">Tagline</label>
                <input value={form.tagline} onChange={(e) => set("tagline", e.target.value)} className="field" placeholder="Masakan Rumahan, Rasa Istimewa." />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Alamat usaha</label>
                <input value={form.address} onChange={(e) => set("address", e.target.value)} className="field" required />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Kebijakan pembatalan</label>
                <textarea value={form.cancellationPolicy} onChange={(e) => set("cancellationPolicy", e.target.value)} className="field min-h-[76px]" />
              </div>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="label">Logo usaha</p>
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl border border-line bg-cream">
                    {form.logoUrl ? (
                       
                      <img src={form.logoUrl} alt="Logo" className="h-full w-full object-contain" />
                    ) : <Store className="h-6 w-6 text-ink-soft" />}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="btn btn-outline btn-sm cursor-pointer"><ImagePlus className="h-3.5 w-3.5" /> {uploading === "logoUrl" ? "Mengunggah..." : "Unggah Logo"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0] || null, "logoUrl", "logo")} disabled={uploading !== ""} /></label>
                    {form.logoUrl ? <button type="button" onClick={() => set("logoUrl", "")} className="text-left text-[11px] text-rose-600 hover:underline">Hapus logo (pakai logo bawaan)</button> : <span className="text-[10.5px] text-ink-soft">Kosongkan untuk logo bawaan sistem.</span>}
                  </div>
                </div>
              </div>
              <div>
                <p className="label">Foto banner beranda</p>
                <div className="flex items-start gap-3">
                  <div className="h-16 w-28 overflow-hidden rounded-2xl border border-line bg-cream">
                    {form.bannerUrl ? (
                       
                      <img src={form.bannerUrl} alt="Banner" className="h-full w-full object-cover" />
                    ) : <div className="flex h-full w-full items-center justify-center text-[10px] text-ink-soft">Bawaan</div>}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="btn btn-outline btn-sm cursor-pointer"><ImagePlus className="h-3.5 w-3.5" /> {uploading === "bannerUrl" ? "Mengunggah..." : "Unggah Banner"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0] || null, "bannerUrl", "banner")} disabled={uploading !== ""} /></label>
                    {form.bannerUrl ? <button type="button" onClick={() => set("bannerUrl", "")} className="text-left text-[11px] text-rose-600 hover:underline">Hapus banner</button> : null}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Kontak & jam */}
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Clock className="h-5 w-5 text-maroon" /> Kontak &amp; Jam Operasional</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label">Nomor WhatsApp bisnis</label>
                <input value={form.whatsappNumber} onChange={(e) => set("whatsappNumber", e.target.value)} className="field" placeholder="08xxxxxxxxxx" inputMode="tel" required />
              </div>
              <div>
                <label className="label">Email kontak (opsional)</label>
                <input type="email" value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} className="field" />
              </div>
              <div>
                <label className="label">Telepon kontak (opsional)</label>
                <input value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value)} className="field" inputMode="tel" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label">Jam buka</label>
                  <input type="time" value={form.hoursOpen} onChange={(e) => set("hoursOpen", e.target.value)} className="field" />
                </div>
                <div>
                  <label className="label">Jam tutup</label>
                  <input type="time" value={form.hoursClose} onChange={(e) => set("hoursClose", e.target.value)} className="field" />
                </div>
              </div>
            </div>
            <div className="mt-4">
              <p className="label">Hari operasional</p>
              <div className="flex flex-wrap gap-2">
                {DAY_ORDER.map((d) => (
                  <button key={d} type="button" onClick={() => toggleDay(d)} className={cn("rounded-full border px-3.5 py-1.5 text-xs font-semibold transition", form.operatingDays.includes(d) ? "border-maroon bg-maroon text-white" : "border-line bg-white text-ink-soft hover:bg-cream")}>{DAY_NAMES[d]}</button>
                ))}
              </div>
            </div>
            <div className="mt-4">
              <p className="label">Hari libur / tutup khusus</p>
              <div className="flex flex-wrap items-center gap-2">
                <input type="date" value={holidayInput} onChange={(e) => setHolidayInput(e.target.value)} className="field !w-auto !py-1.5 text-[13px]" />
                <button type="button" onClick={addHoliday} className="btn btn-outline btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah</button>
              </div>
              {form.holidays.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {form.holidays.map((h) => (
                    <span key={h} className="inline-flex items-center gap-1 rounded-full bg-cream px-2.5 py-1 text-xs font-semibold text-ink">
                      {new Date(`${h}T00:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
                      <button type="button" onClick={() => set("holidays", form.holidays.filter((x) => x !== h))} className="rounded-full p-0.5 text-ink-soft hover:bg-white hover:text-rose-600" aria-label="Hapus hari libur"><X className="h-3 w-3" /></button>
                    </span>
                  ))}
                </div>
              ) : <p className="mt-1 text-[11px] text-ink-soft">Belum ada hari libur. Toko otomatis tutup pada tanggal yang ditambahkan.</p>}
            </div>
          </section>

          {/* Pemesanan & pengiriman */}
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><MapPin className="h-5 w-5 text-maroon" /> Pemesanan &amp; Pengiriman</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label">Status Toko</label>
                <select value={form.storeStatusMode} onChange={(e) => set("storeStatusMode", e.target.value as "AUTO" | "OPEN" | "CLOSED")} className="field">
                  <option value="AUTO">Otomatis (sesuai jam buka)</option>
                  <option value="OPEN">Buka (Manual)</option>
                  <option value="CLOSED">Tutup Sementara (Manual)</option>
                </select>
              </div>
              <div>
                <label className="label">Minimum pemesanan (Rp)</label>
                <input type="number" min="0" value={form.minOrder} onChange={(e) => set("minOrder", e.target.value)} className="field" />
                <p className="mt-1 text-[10.5px] text-ink-soft">0 = tanpa minimum. Berlaku untuk pesanan online.</p>
              </div>
              <div>
                <label className="label">Radius layanan pengiriman (km)</label>
                <input type="number" min="0" step="0.1" value={form.deliveryRadiusKm} onChange={(e) => set("deliveryRadiusKm", e.target.value)} className="field" placeholder="Kosongkan = tanpa batas" />
              </div>
            </div>
          </section>

          {/* Pembayaran */}
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Wallet className="h-5 w-5 text-maroon" /> Pembayaran</h2>
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <p className="label">Rekening bank (transfer manual)</p>
                <button type="button" onClick={() => set("bankAccounts", [...form.bankAccounts, { bankName: "", accountNumber: "", accountHolder: "" }])} className="btn btn-outline btn-sm"><Plus className="h-3.5 w-3.5" /> Rekening</button>
              </div>
              {form.bankAccounts.length === 0 ? <p className="rounded-xl border border-dashed border-line bg-cream/40 px-3.5 py-3 text-xs text-ink-soft">Belum ada rekening bank. Metode transfer tidak akan menampilkan instruksi pembayaran.</p> : (
                <div className="mt-2 space-y-2">
                  {form.bankAccounts.map((b, idx) => (
                    <div key={idx} className="grid gap-2 rounded-xl border border-line bg-white p-3 sm:grid-cols-[1fr_1fr_1fr_36px]">
                      <input value={b.bankName} onChange={(e) => setBank(idx, { bankName: e.target.value })} className="field !py-1.5 text-[13px]" placeholder="Nama bank (BCA)" />
                      <input value={b.accountNumber} onChange={(e) => setBank(idx, { accountNumber: e.target.value })} className="field !py-1.5 text-[13px]" placeholder="No. rekening" inputMode="numeric" />
                      <input value={b.accountHolder} onChange={(e) => setBank(idx, { accountHolder: e.target.value })} className="field !py-1.5 text-[13px]" placeholder="Atas nama" />
                      <button type="button" onClick={() => set("bankAccounts", form.bankAccounts.filter((_, i) => i !== idx))} className="rounded-full p-1.5 text-ink-soft hover:bg-rose-50 hover:text-rose-600" aria-label="Hapus rekening"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="mt-5 rounded-2xl border border-line bg-cream/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display text-base font-black text-ink">QRIS</p>
                  <p className="text-[11px] text-ink-soft">Tampilkan QRIS resmi milik bisnis di halaman checkout &amp; pembayaran.</p>
                </div>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-ink">
                  <input type="checkbox" checked={form.qris.enabled} onChange={(e) => setForm((f) => ({ ...f, qris: { ...f.qris, enabled: e.target.checked } }))} className="h-4 w-4 accent-[#7b232b]" /> Aktifkan QRIS
                </label>
              </div>
              <div className="mt-3 grid gap-4 sm:grid-cols-[140px_1fr]">
                <div>
                  <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-2xl border border-line bg-white">
                    {form.qris.imageUrl ? (
                       
                      <img src={form.qris.imageUrl} alt="QRIS" className="h-full w-full object-contain" />
                    ) : <span className="px-2 text-center text-[10px] text-ink-soft">Belum ada gambar QRIS</span>}
                  </div>
                  <label className="btn btn-outline btn-sm mt-2 w-32 cursor-pointer"><ImagePlus className="h-3.5 w-3.5" /> {uploading === "qrisImage" ? "Mengunggah..." : "Unggah QRIS"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => void onUpload(e.target.files?.[0] || null, "qrisImage", "qris")} disabled={uploading !== ""} /></label>
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="label">Nama merchant QRIS</label>
                    <input value={form.qris.merchantName} onChange={(e) => setForm((f) => ({ ...f, qris: { ...f.qris, merchantName: e.target.value } }))} className="field" placeholder="Dapoer Bu Enong" />
                  </div>
                  <div>
                    <label className="label">Catatan QRIS</label>
                    <textarea value={form.qris.notes} onChange={(e) => setForm((f) => ({ ...f, qris: { ...f.qris, notes: e.target.value } }))} className="field min-h-[64px]" placeholder="Contoh: scan QRIS, lalu unggah bukti pembayaran di halaman pesanan." />
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* Sidebar */}
        <aside className="space-y-4">
          <section className="card p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><Users className="h-5 w-5 text-maroon" /> Media Sosial</h2>
            <div className="mt-3 space-y-3">
              <div>
                <label className="label">Instagram</label>
                <input value={form.social.instagram} onChange={(e) => setForm((f) => ({ ...f, social: { ...f.social, instagram: e.target.value } }))} className="field" placeholder="https://instagram.com/..." />
              </div>
              <div>
                <label className="label">Facebook</label>
                <input value={form.social.facebook} onChange={(e) => setForm((f) => ({ ...f, social: { ...f.social, facebook: e.target.value } }))} className="field" placeholder="https://facebook.com/..." />
              </div>
              <div>
                <label className="label">TikTok</label>
                <input value={form.social.tiktok} onChange={(e) => setForm((f) => ({ ...f, social: { ...f.social, tiktok: e.target.value } }))} className="field" placeholder="https://tiktok.com/@..." />
              </div>
            </div>
          </section>
          <div className="rounded-2xl border border-line bg-white p-4 text-[11px] leading-relaxed text-ink-soft">
            <p className="font-bold text-ink">Catatan penting</p>
            <p className="mt-1">Perubahan langsung berlaku di website publik setelah disimpan. Jam operasional &amp; hari libur dipakai untuk menampilkan status toko dan validasi checkout.</p>
            <p className="mt-2">Data sensitif seperti API key WhatsApp tidak disimpan di sini — gunakan environment variable server.</p>
          </div>
        </aside>
      </div>

      {/* Zona pengiriman */}
      <section className="card mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-black text-ink">Zona Pengiriman</h2>
            <p className="text-[11px] text-ink-soft">Tarif ongkir dihitung dari zona berdasarkan kecamatan &amp; desa. Tidak ada asumsi ongkir tanpa konfigurasi.</p>
          </div>
          <button type="button" onClick={openZoneCreate} className="btn btn-maroon btn-sm"><Plus className="h-3.5 w-3.5" /> Tambah Zona</button>
        </div>
        {zones.length === 0 ? (
          <div className="p-5"><EmptyState title="Belum ada zona pengiriman" description="Pelanggan belum dapat melakukan pengiriman sampai zona aktif tersedia." action={<button type="button" onClick={openZoneCreate} className="btn btn-maroon btn-sm">Tambah Zona</button>} /></div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-cream/40 text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Zona</th>
                    <th className="px-4 py-2.5 font-semibold">Kecamatan</th>
                    <th className="px-4 py-2.5 font-semibold">Desa / Kelurahan</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Ongkir</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Min. Order</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Gratis Ongkir ≥</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {zones.map((z) => (
                    <tr key={z.id} className="hover:bg-cream/25">
                      <td className="px-4 py-3"><p className="font-bold text-ink">{z.name}</p><p className="text-[10.5px] text-ink-soft">Urutan {z.sortOrder}</p></td>
                      <td className="px-4 py-3 text-ink-soft">{z.kecamatan}</td>
                      <td className="max-w-[260px] px-4 py-3 text-xs text-ink-soft">{(z.villages || []).length > 0 ? z.villages.join(", ") : <span className="italic">Semua desa di kecamatan ini</span>}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold text-ink">{formatRupiah(z.fee)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-ink-soft">{formatRupiah(z.minOrder)}</td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-ink-soft">{z.freeDeliveryMin !== null ? formatRupiah(z.freeDeliveryMin) : "-"}</td>
                      <td className="px-4 py-3"><Badge tone={z.isActive ? "green" : "gray"}>{z.isActive ? "Aktif" : "Nonaktif"}</Badge></td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button type="button" onClick={() => openZoneEdit(z)} className="btn btn-outline btn-sm"><Pencil className="h-3.5 w-3.5" /> Edit</button>
                          <button type="button" onClick={() => setDeleteZone(z)} className="btn btn-ghost btn-sm !text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 p-3 md:hidden">
              {zones.map((z) => (
                <div key={z.id} className="rounded-2xl border border-line bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div><p className="font-bold text-ink">{z.name}</p><p className="text-xs text-ink-soft">Kec. {z.kecamatan} · {formatRupiah(z.fee)}</p></div>
                    <Badge tone={z.isActive ? "green" : "gray"}>{z.isActive ? "Aktif" : "Nonaktif"}</Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-ink-soft">{(z.villages || []).length > 0 ? z.villages.join(", ") : "Semua desa di kecamatan ini"}</p>
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => openZoneEdit(z)} className="btn btn-outline btn-sm flex-1">Edit</button>
                    <button type="button" onClick={() => setDeleteZone(z)} className="btn btn-ghost btn-sm !text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      {/* Modal zona */}
      <Modal open={zoneModal.open} onClose={() => setZoneModal((m) => ({ ...m, open: false }))} title={zoneModal.id ? "Edit Zona Pengiriman" : "Tambah Zona Pengiriman"} size="md"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setZoneModal((m) => ({ ...m, open: false }))}>Batal</button><button type="submit" form="zone-form" disabled={savingZone} className="btn btn-maroon btn-sm">{savingZone ? "Menyimpan..." : "Simpan Zona"}</button></>}
      >
        <form id="zone-form" onSubmit={submitZone} className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">Nama zona</label>
            <input value={zoneModal.form.name} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, name: e.target.value } }))} className="field" placeholder="Jiput Kota" required />
          </div>
          <div>
            <label className="label">Kecamatan</label>
            <input value={zoneModal.form.kecamatan} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, kecamatan: e.target.value } }))} className="field" placeholder="Jiput" required />
          </div>
          <div className="sm:col-span-2">
            <label className="label">Desa / kelurahan tercakup <span className="font-normal text-ink-soft/70">(pisahkan dengan koma — kosongkan = seluruh desa di kecamatan)</span></label>
            <textarea value={zoneModal.form.villagesText} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, villagesText: e.target.value } }))} className="field min-h-[68px]" placeholder="Jiput, Sukacai, Nailum" />
          </div>
          <div>
            <label className="label">Biaya pengiriman (Rp)</label>
            <input type="number" min="0" value={zoneModal.form.fee} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, fee: e.target.value } }))} className="field" />
          </div>
          <div>
            <label className="label">Minimum order zona (Rp)</label>
            <input type="number" min="0" value={zoneModal.form.minOrder} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, minOrder: e.target.value } }))} className="field" />
          </div>
          <div>
            <label className="label">Gratis ongkir jika belanja ≥ (Rp)</label>
            <input type="number" min="0" value={zoneModal.form.freeDeliveryMin} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, freeDeliveryMin: e.target.value } }))} className="field" placeholder="Kosongkan = tidak pernah gratis" />
          </div>
          <div>
            <label className="label">Urutan tampil</label>
            <input type="number" min="0" value={zoneModal.form.sortOrder} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, sortOrder: e.target.value } }))} className="field" />
          </div>
          <label className="inline-flex items-center gap-2 text-sm text-ink sm:col-span-2">
            <input type="checkbox" checked={zoneModal.form.isActive} onChange={(e) => setZoneModal((m) => ({ ...m, form: { ...m.form, isActive: e.target.checked } }))} className="h-4 w-4 accent-[#7b232b]" /> Zona aktif
          </label>
        </form>
      </Modal>

      <Modal open={Boolean(deleteZone)} onClose={() => setDeleteZone(null)} title="Hapus zona pengiriman?" size="sm"
        footer={<><button type="button" className="btn btn-outline btn-sm" onClick={() => setDeleteZone(null)}>Batal</button><button type="button" className="btn btn-danger btn-sm" onClick={confirmDeleteZone}>Hapus</button></>}
      >
        <p className="text-sm text-ink-soft">Zona <strong className="text-ink">{deleteZone?.name}</strong> akan dihapus. Jika masih dipakai pesanan lama, nonaktifkan saja agar riwayat tetap utuh.</p>
      </Modal>
    </form>
  );
}
