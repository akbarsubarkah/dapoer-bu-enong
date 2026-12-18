import type { Metadata } from "next";
import { PackageSearch } from "lucide-react";
import { TrackLookupForm } from "@/components/store/TrackLookupForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Lacak Pesanan" };

export default function TrackLandingPage() {
  return (
    <div className="wrap py-12">
      <div className="mx-auto max-w-lg rounded-[2rem] border border-line bg-white p-7 shadow-sm sm:p-9">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-cream text-maroon"><PackageSearch className="h-7 w-7" /></div>
        <p className="eyebrow mt-5 text-orange">Pelacakan Pesanan</p>
        <h1 className="mt-1 font-display text-3xl font-black text-ink">Lacak Pesanan Anda</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Masukkan nomor pesanan dan token akses yang Anda terima setelah checkout. Token juga dikirim melalui notifikasi WhatsApp.
        </p>
        <div className="mt-6"><TrackLookupForm /></div>
        <p className="mt-5 rounded-xl bg-cream px-3.5 py-3 text-xs leading-relaxed text-ink-soft">
          Tidak menemukan token? Hubungi admin Dapoer Bu Enong melalui tombol WhatsApp di pojok kanan bawah dengan menyebutkan nomor pesanan Anda.
        </p>
      </div>
    </div>
  );
}
