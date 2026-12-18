"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Banknote, Clock, LocateFixed, MapPin, MessageCircle, QrCode, ShieldCheck, ShoppingBag, Truck } from "lucide-react";
import { useCart } from "./CartContext";
import { apiFetch, errorMessage, newIdempotencyKey } from "@/lib/client";
import { formatDateTimeLocalWIB, formatRupiah, waLink } from "@/lib/format";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import type { PublicSettings } from "@/lib/settings";

export function CheckoutForm({ settings }: { settings: PublicSettings }) {
  const router = useRouter();
  const { ready, items, subtotal, clearCart } = useCart();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [zoneId, setZoneId] = useState(settings.zones[0]?.id || "");
  const [village, setVillage] = useState("");
  const [landmark, setLandmark] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [notes, setNotes] = useState("");
  const [scheduleType, setScheduleType] = useState<"ASAP" | "SCHEDULED">("ASAP");
  const [scheduledAt, setScheduledAt] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "BANK_TRANSFER" | "QRIS">("COD");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [bannerError, setBannerError] = useState("");
  const idemRef = useRef<string>("");

  useEffect(() => { if (!idemRef.current) idemRef.current = newIdempotencyKey(); }, []);

  const zone = useMemo(() => settings.zones.find((z) => z.id === zoneId) || null, [settings.zones, zoneId]);
  const zoneMinOrder = zone ? Math.max(settings.minOrder, zone.minOrder) : settings.minOrder;
  const belowMin = Boolean(zone) && subtotal < zoneMinOrder;
  const freeDelivery = Boolean(zone?.freeDeliveryMin && subtotal >= zone.freeDeliveryMin);
  const deliveryFee = zone ? (freeDelivery ? 0 : zone.fee) : 0;
  const total = Math.max(0, subtotal + deliveryFee);
  const minSchedule = formatDateTimeLocalWIB(new Date(Date.now() + 30 * 60_000));

  const useMyLocation = () => {
    if (!navigator.geolocation) { toast("Browser tidak mendukung fitur lokasi.", "error"); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(7));
        setLng(pos.coords.longitude.toFixed(7));
        toast("Koordinat lokasi berhasil diambil", "success");
      },
      () => toast("Gagal mengambil lokasi. Isi koordinat secara manual atau gunakan patokan alamat.", "error"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!ready) {
    return (
      <div className="wrap py-8">
        <div className="skeleton h-10 w-48" />
        <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]"><div className="skeleton h-[480px]" /><div className="skeleton h-80" /></div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="wrap py-16">
        <div className="mx-auto max-w-md rounded-[2rem] border border-dashed border-line bg-white px-6 py-12 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-cream text-maroon"><ShoppingBag className="h-7 w-7" /></div>
          <h1 className="mt-4 font-display text-2xl font-black text-ink">Belum ada item untuk checkout</h1>
          <p className="mt-2 text-sm text-ink-soft">Tambahkan menu favorit Anda terlebih dahulu, lalu kembali ke halaman ini.</p>
          <Link href="/menu" className="btn btn-maroon mt-5">Lihat Menu</Link>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBannerError("");
    if (name.trim().length < 2) { setBannerError("Nama pemesan minimal 2 karakter."); return; }
    if (phone.replace(/[^0-9]/g, "").length < 9) { setBannerError("Nomor WhatsApp tidak valid (minimal 9 digit)."); return; }
    if (!zone) { setBannerError("Pilih zona pengiriman terlebih dahulu."); return; }
    if (address.trim().length < 5) { setBannerError("Alamat pengiriman minimal 5 karakter."); return; }
    if (belowMin) { setBannerError(`Minimal pemesanan untuk ${zone.name} adalah ${formatRupiah(zoneMinOrder)}.`); return; }
    if (scheduleType === "SCHEDULED") {
      if (!scheduledAt) { setBannerError("Pilih tanggal dan jam pengiriman."); return; }
      const t = new Date(`${scheduledAt}:00+07:00`);
      if (Number.isNaN(t.getTime()) || t.getTime() < Date.now()) { setBannerError("Waktu pengiriman tidak boleh di masa lalu."); return; }
    }

    setSubmitting(true);
    const payload = {
      customerName: name.trim(), customerPhone: phone.trim(), customerEmail: null,
      address: address.trim(), zoneId: zone.id, kecamatan: zone.kecamatan, village: village.trim(),
      landmark: landmark.trim(), lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null,
      notes: notes.trim(), scheduleType,
      scheduledAt: scheduleType === "SCHEDULED" && scheduledAt ? `${scheduledAt}:00+07:00` : null,
      paymentMethod, voucherCode: null,
      items: items.map((i) => ({ productId: i.productId, variantId: i.variantId, quantity: i.quantity, notes: i.notes })),
    };

    try {
      const res = await apiFetch<{ orderNumber: string; guestToken: string }>("/api/v1/public/orders", {
        method: "POST", headers: { "Idempotency-Key": idemRef.current }, json: payload,
      });
      let proofUploaded = false;
      if ((paymentMethod === "BANK_TRANSFER" || paymentMethod === "QRIS") && proofFile) {
        try {
          const fd = new FormData();
          fd.append("file", proofFile);
          if (proofNote.trim()) fd.append("note", proofNote.trim());
          await apiFetch(`/api/v1/public/orders/${res.orderNumber}/payment-proof?token=${encodeURIComponent(res.guestToken)}`, {
            method: "POST",
            body: fd,
          });
          proofUploaded = true;
        } catch (uploadErr) {
          toast(`Pesanan dibuat, tetapi bukti bayar gagal diunggah (${errorMessage(uploadErr)}). Silakan unggah ulang di halaman pelacakan.`, "error");
        }
      }
      clearCart();
      idemRef.current = newIdempotencyKey();
      if (proofUploaded) {
        toast("Pesanan & bukti pembayaran berhasil dikirim! Mengarahkan ke halaman pelacakan...", "success");
      } else {
        toast("Pesanan berhasil dibuat! Mengarahkan ke halaman pelacakan...", "success");
      }
      router.push(`/track/${res.orderNumber}?token=${res.guestToken}&new=1`);
    } catch (err) {
      const msg = errorMessage(err);
      setBannerError(msg);
      toast(msg, "error");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="wrap py-8">
      <Link href="/cart" className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft transition hover:text-maroon">
        <ArrowLeft className="h-4 w-4" /> Kembali ke keranjang
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-orange">Checkout</p>
          <h1 className="mt-1 font-display text-3xl font-black text-ink sm:text-4xl">Selesaikan Pesanan Anda</h1>
        </div>
        <p className="text-xs text-ink-soft">Tanpa daftar akun atau login — setiap pesanan diproses sebagai tamu.</p>
      </div>

      {bannerError ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800" role="alert">
          {bannerError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-6 grid gap-5 lg:grid-cols-[1fr_380px]" noValidate>
        <div className="space-y-5">
          {/* Data pemesan */}
          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-[11px] text-white">1</span> Data Pemesan</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="co-name">Nama lengkap</label>
                <input id="co-name" value={name} onChange={(e) => setName(e.target.value)} className="field" placeholder="Contoh: Ibu Siti Aminah" autoComplete="name" />
              </div>
              <div>
                <label className="label" htmlFor="co-phone">Nomor WhatsApp</label>
                <input id="co-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className="field" placeholder="08xxxxxxxxxx" inputMode="tel" autoComplete="tel" />
                <p className="mt-1 text-[11px] text-ink-soft">Kami kirim update status pesanan lewat WhatsApp.</p>
              </div>
            </div>
          </section>

          {/* Alamat */}
          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-[11px] text-white">2</span> Alamat Pengiriman</h2>

            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="co-zone">Zona pengiriman / kecamatan</label>
                <select
                  id="co-zone" value={zoneId}
                  onChange={(e) => { const id = e.target.value; setZoneId(id); const z = settings.zones.find((x) => x.id === id); if (!z || !z.villages.includes(village)) setVillage(""); }}
                  className="field"
                >
                  <option value="">— Pilih zona —</option>
                  {settings.zones.map((z) => (
                    <option key={z.id} value={z.id}>{z.name} · Kec. {z.kecamatan}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="co-village">Desa / kelurahan</label>
                {zone && zone.villages.length > 0 ? (
                  <select id="co-village" value={village} onChange={(e) => setVillage(e.target.value)} className="field">
                    <option value="">— Pilih desa/kelurahan —</option>
                    {zone.villages.map((v) => <option key={v} value={v}>{v}</option>)}
                  </select>
                ) : (
                  <input id="co-village" value={village} onChange={(e) => setVillage(e.target.value)} className="field" placeholder="Nama desa/kelurahan" />
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="co-address">Alamat lengkap</label>
                <textarea id="co-address" value={address} onChange={(e) => setAddress(e.target.value)} className="field min-h-[84px]" placeholder="Nama jalan / kampung, RT/RW, nomor rumah, warna cat rumah..." />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="co-landmark">Patokan lokasi <span className="font-normal text-ink-soft/70">(opsional)</span></label>
                <input id="co-landmark" value={landmark} onChange={(e) => setLandmark(e.target.value)} className="field" placeholder="Contoh: dekat mushola, sebelah warung Bu Ida" />
              </div>
            </div>

            {zone ? (
              <div className="mt-4 rounded-xl bg-cream px-4 py-3 text-xs leading-relaxed text-ink-soft">
                <strong className="text-ink">{zone.name}</strong> — min. belanja {formatRupiah(Math.max(settings.minOrder, zone.minOrder))}.
                {belowMin ? <span className="block font-semibold text-rose-600">Belanja Anda belum mencapai minimal pemesanan zona ini (kurang {formatRupiah(zoneMinOrder - subtotal)}).</span> : null}
              </div>
            ) : (
              <p className="mt-3 text-xs text-ink-soft">Pilih zona untuk melihat minimal pemesanan.</p>
            )}

            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div>
                <label className="label" htmlFor="co-lat">Latitude <span className="font-normal text-ink-soft/70">(opsional)</span></label>
                <input id="co-lat" value={lat} onChange={(e) => setLat(e.target.value)} className="field" placeholder="-6.4167" inputMode="decimal" />
              </div>
              <div>
                <label className="label" htmlFor="co-lng">Longitude <span className="font-normal text-ink-soft/70">(opsional)</span></label>
                <input id="co-lng" value={lng} onChange={(e) => setLng(e.target.value)} className="field" placeholder="105.9167" inputMode="decimal" />
              </div>
              <button type="button" onClick={useMyLocation} className="btn btn-outline btn-sm h-[42px]">
                <LocateFixed className="h-4 w-4" /> Lokasi Saya
              </button>
            </div>
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-ink-soft"><MapPin className="mt-0.5 h-3 w-3 shrink-0" /> Pin koordinat membantu kurir menemukan lokasi Anda lebih cepat. Anda juga dapat menyalin koordinat dari Google Maps.</p>
          </section>

          {/* Waktu pengiriman */}
          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-[11px] text-white">3</span> Waktu Pengiriman</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => setScheduleType("ASAP")} className={cn("rounded-2xl border p-4 text-left transition", scheduleType === "ASAP" ? "border-maroon bg-maroon/5 shadow-sm" : "border-line bg-white hover:border-orange/50")}>
                <p className="flex items-center gap-2 font-bold text-ink"><Clock className="h-4 w-4 text-orange" /> Antar secepatnya</p>
                <p className="mt-1 text-xs text-ink-soft">Pesanan langsung diproses setelah dikonfirmasi.</p>
              </button>
              <button type="button" onClick={() => setScheduleType("SCHEDULED")} className={cn("rounded-2xl border p-4 text-left transition", scheduleType === "SCHEDULED" ? "border-maroon bg-maroon/5 shadow-sm" : "border-line bg-white hover:border-orange/50")}>
                <p className="flex items-center gap-2 font-bold text-ink"><Clock className="h-4 w-4 text-orange" /> Jadwalkan pengiriman</p>
                <p className="mt-1 text-xs text-ink-soft">Pilih tanggal &amp; jam khusus untuk diantar.</p>
              </button>
            </div>
            {scheduleType === "SCHEDULED" ? (
              <div className="mt-3">
                <label className="label" htmlFor="co-schedule">Tanggal &amp; jam pengiriman (WIB)</label>
                <input id="co-schedule" type="datetime-local" value={scheduledAt} min={minSchedule} onChange={(e) => setScheduledAt(e.target.value)} className="field sm:max-w-xs" />
              </div>
            ) : null}
          </section>

          {/* Pembayaran */}
          <section className="card p-5 sm:p-6">
            <h2 className="flex items-center gap-2 font-display text-lg font-black text-ink"><span className="flex h-6 w-6 items-center justify-center rounded-full bg-maroon text-[11px] text-white">4</span> Metode Pembayaran</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                { id: "COD" as const, title: "COD", sub: "Bayar tunai saat pesanan diantar", icon: Banknote },
                { id: "BANK_TRANSFER" as const, title: "Transfer Bank", sub: "Transfer ke rekening resmi kami", icon: Banknote },
                { id: "QRIS" as const, title: "QRIS", sub: "Scan QRIS lalu unggah bukti bayar", icon: QrCode },
              ].map((m) => (
                <button key={m.id} type="button" onClick={() => setPaymentMethod(m.id)} className={cn("rounded-2xl border p-4 text-left transition", paymentMethod === m.id ? "border-maroon bg-maroon/5 shadow-sm" : "border-line bg-white hover:border-orange/50")}>
                  <m.icon className={cn("h-5 w-5", paymentMethod === m.id ? "text-maroon" : "text-ink-soft")} />
                  <p className="mt-2 font-bold text-ink">{m.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-soft">{m.sub}</p>
                </button>
              ))}
            </div>

            {paymentMethod === "BANK_TRANSFER" ? (
              <div className="mt-4 rounded-2xl border border-line bg-cream/60 p-4 text-sm">
                <p className="font-semibold text-ink">Transfer ke salah satu rekening resmi:</p>
                {settings.bankAccounts.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-ink-soft">
                    {settings.bankAccounts.map((b, i) => (
                      <li key={i}><strong className="text-ink">{b.bankName}</strong> {b.accountNumber} <span className="text-xs">a.n. {b.accountHolder}</span></li>
                    ))}
                  </ul>
                ) : <p className="mt-1 text-xs text-ink-soft">Info rekening akan diinformasikan admin via WhatsApp.</p>}
                <p className="mt-2 text-xs text-ink-soft">Lampirkan bukti transfer di bawah ini atau unggah nanti di halaman pelacakan pesanan. Pesanan diproses setelah pembayaran diverifikasi admin.</p>
              </div>
            ) : null}
            {paymentMethod === "QRIS" ? (
              <div className="mt-4 rounded-2xl border border-line bg-cream/60 p-4 text-sm">
                <p className="font-semibold text-ink">Pembayaran QRIS</p>
                {settings.qrisInfo.imageUrl ? (
                   
                  <img src={settings.qrisInfo.imageUrl} alt="QRIS Dapoer Bu Enong" className="mt-2 w-44 rounded-xl border border-line bg-white p-2" />
                ) : null}
                {settings.qrisInfo.notes ? <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{settings.qrisInfo.notes}</p> : null}
                <p className="mt-2 text-xs text-ink-soft">Lampirkan bukti pembayaran di bawah ini atau unggah setelah pesanan dibuat; admin akan memverifikasi secara manual.</p>
              </div>
            ) : null}
            {paymentMethod === "COD" ? (
              <div className="mt-4 rounded-2xl border border-line bg-cream/60 p-4 text-xs leading-relaxed text-ink-soft">
                <strong className="text-ink">Bayar di tempat (COD).</strong> Siapkan uang tunai sesuai total pesanan saat kurir tiba. Status pembayaran berubah menjadi lunas setelah pembayaran diterima dan dicatat petugas.
              </div>
            ) : (
              <div className="mt-4 rounded-2xl border border-line bg-white p-4">
                <p className="text-sm font-bold text-ink">Unggah Bukti Transfer / Pembayaran <span className="font-sans text-xs font-normal text-ink-soft">(opsional, bisa menyusul)</span></p>
                <p className="mt-0.5 text-xs text-ink-soft">Jika sudah transfer/scan QRIS, Anda dapat langsung melampirkan foto/screenshot bukti bayar di sini (JPG, PNG, WEBP, maks. 5 MB).</p>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  <input
                    id="co-proof-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                    className="field file:mr-3 file:rounded-full file:border-0 file:bg-maroon file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
                  />
                  <input
                    value={proofNote}
                    onChange={(e) => setProofNote(e.target.value)}
                    className="field"
                    placeholder="Catatan (opsional): nama pengirim, bank..."
                    maxLength={200}
                  />
                </div>
                {proofFile ? (
                  <p className="mt-2 text-xs font-medium text-emerald-700">File siap diunggah: {proofFile.name}</p>
                ) : null}
              </div>
            )}
          </section>

          {/* Catatan */}
          <section className="card p-5 sm:p-6">
            <h2 className="font-display text-lg font-black text-ink">Catatan Pesanan <span className="font-sans text-xs font-normal text-ink-soft">(opsional)</span></h2>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} className="field mt-3 min-h-[80px]" placeholder="Contoh: sambal dipisah, jangan terlalu pedas, titip ke satpam bila tidak ada di rumah..." />
          </section>
        </div>

        {/* Ringkasan */}
        <aside className="h-fit space-y-4 lg:sticky lg:top-28">
          <div className="card p-5">
            <h2 className="font-display text-lg font-black text-ink">Ringkasan Pesanan</h2>
            <ul className="thin-scroll mt-3.5 max-h-64 space-y-2.5 overflow-y-auto pr-1">
              {items.map((item) => (
                <li key={item.key} className="flex items-start justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="line-clamp-1 font-semibold text-ink">{item.name}</p>
                    <p className="text-[11px] text-ink-soft">
                      {item.quantity}× {formatRupiah(item.unitPrice)}{item.variantName ? ` · ${item.variantName}` : ""}
                    </p>
                    {item.notes ? <p className="line-clamp-1 text-[11px] text-orange-dark">“{item.notes}”</p> : null}
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-ink">{formatRupiah(item.unitPrice * item.quantity)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-4 border-t border-line pt-3 text-sm">
              <dl className="space-y-2">
                <div className="flex justify-between text-ink-soft"><dt>Subtotal</dt><dd className="font-semibold text-ink">{formatRupiah(subtotal)}</dd></div>
                <div className="flex justify-between text-ink-soft">
                  <dt className="inline-flex items-center gap-1"><Truck className="h-3.5 w-3.5" /> Ongkir {zone ? `(${zone.name})` : ""}</dt>
                  <dd className="font-semibold text-ink">{zone ? (freeDelivery ? "Gratis" : formatRupiah(deliveryFee)) : "—"}</dd>
                </div>
                {freeDelivery ? <p className="text-[11px] font-medium text-emerald-700">Gratis ongkir diterapkan untuk zona ini 🎉</p> : null}
                <div className="flex items-end justify-between border-t border-line pt-3">
                  <dt className="font-semibold text-ink">Total Bayar</dt>
                  <dd className="font-display text-2xl font-black text-maroon">{formatRupiah(total)}</dd>
                </div>
              </dl>
            </div>

            {!settings.isOpenNow ? (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
                Toko sedang tutup sementara ({settings.hoursOpen}–{settings.hoursClose} WIB). Pesanan baru belum dapat diproses saat ini.
              </div>
            ) : null}

            <button type="submit" disabled={submitting || belowMin || !settings.isOpenNow} className="btn btn-maroon btn-lg mt-5 w-full">
              {!settings.isOpenNow ? "Toko Sedang Tutup" : submitting ? "Membuat pesanan..." : "Buat Pesanan"}
            </button>
            <p className="mt-2.5 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-soft">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf" />
              Dengan membuat pesanan, Anda menyetujui kebijakan pembatalan kami: {settings.cancellationPolicy}
            </p>
          </div>
          <a href={waLink(settings.whatsappNumber, "Halo Dapoer Bu Enong, saya butuh bantuan checkout.")} target="_blank" rel="noopener noreferrer" className="btn btn-outline w-full">
            <MessageCircle className="h-4 w-4" /> Butuh bantuan? Chat admin
          </a>
        </aside>
      </form>
    </div>
  );
}
