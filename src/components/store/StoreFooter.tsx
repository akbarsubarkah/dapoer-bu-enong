import Link from "next/link";
import { Banknote, MapPin, MessageCircle, Truck } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { DAY_NAMES, DAY_ORDER } from "@/lib/constants";
import { waLink } from "@/lib/format";
import type { PublicSettings } from "@/lib/settings";

export function StoreFooter({ settings }: { settings: PublicSettings }) {
  const days = DAY_ORDER.filter((d) => settings.operatingDays.includes(d)).map((d) => DAY_NAMES[d]);
  return (
    <footer className="no-print mt-16">
      <div className="bg-maroon text-white">
        <div className="wrap grid gap-5 py-7 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-start gap-3">
            <Truck className="mt-0.5 h-6 w-6 shrink-0 text-orange" />
            <div><p className="font-bold">Delivery Sendiri</p><p className="text-sm text-white/75">Area Jiput &amp; sekitarnya</p></div>
          </div>
          <div className="flex items-start gap-3">
            <Banknote className="mt-0.5 h-6 w-6 shrink-0 text-orange" />
            <div><p className="font-bold">Pembayaran Lengkap</p><p className="text-sm text-white/75">COD, Transfer Bank, QRIS</p></div>
          </div>
          <div className="flex items-start gap-3">
            <MessageCircle className="mt-0.5 h-6 w-6 shrink-0 text-orange" />
            <div><p className="font-bold">Notifikasi WhatsApp</p><p className="text-sm text-white/75">Info status pesanan langsung</p></div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-6 w-6 shrink-0 text-orange" />
            <div><p className="font-bold">{settings.businessName}</p><p className="text-sm text-white/75">{settings.address}</p></div>
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 bg-[#611b22] text-white">
        <div className="wrap grid gap-8 py-10 md:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            <Logo size={44} light />
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/70">{settings.tagline} Dimasak fresh di dapur kami di Jiput, Pandeglang, lalu diantar hangat ke rumah Anda.</p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              <a
                href={waLink(settings.whatsappNumber, "Halo Dapoer Bu Enong, saya ingin bertanya tentang menu.")}
                target="_blank" rel="noopener noreferrer"
                className="btn bg-[#25D366] text-white hover:bg-[#1fb457]"
              >
                <MessageCircle className="h-4 w-4" /> Chat WhatsApp
              </a>
              {settings.socialMedia.instagram ? (
                <a
                  href={settings.socialMedia.instagram}
                  target="_blank" rel="noopener noreferrer"
                  aria-label="Instagram Dapoer Bu Enong"
                  className="btn border border-white/20 bg-white/10 text-white hover:bg-white/20"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                  </svg>
                  Instagram
                </a>
              ) : null}
              {settings.socialMedia.tiktok ? (
                <a
                  href={settings.socialMedia.tiktok}
                  target="_blank" rel="noopener noreferrer"
                  aria-label="TikTok Dapoer Bu Enong"
                  className="btn border border-white/20 bg-white/10 text-white hover:bg-white/20"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.77a8.18 8.18 0 0 0 4.78 1.52V6.84a4.85 4.85 0 0 1-1.01-.15z" />
                  </svg>
                  TikTok
                </a>
              ) : null}
            </div>
          </div>
          <div>
            <p className="eyebrow text-orange">Jelajahi</p>
            <ul className="mt-3 space-y-2 text-sm text-white/80">
              <li><Link href="/" className="hover:text-white">Beranda</Link></li>
              <li><Link href="/menu" className="hover:text-white">Menu &amp; Katalog</Link></li>
              <li><Link href="/track" className="hover:text-white">Lacak Pesanan</Link></li>
            </ul>
          </div>
          <div>
            <p className="eyebrow text-orange">Jam Operasional</p>
            <p className="mt-3 text-sm text-white/85">{settings.hoursOpen} – {settings.hoursClose} WIB</p>
            <p className="mt-1 text-sm text-white/60">{days.length === 7 ? "Buka setiap hari" : `Buka: ${days.join(", ")}`}</p>
            <p className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${settings.isOpenNow ? "bg-emerald-400/15 text-emerald-200" : "bg-white/10 text-white/70"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${settings.isOpenNow ? "bg-emerald-300" : "bg-white/50"}`} />
              {settings.isOpenNow ? "Sedang buka" : "Sedang tutup"}
            </p>
            <p className="mt-4 text-sm text-white/70">WA: {settings.whatsappNumber}</p>
            {settings.contactEmail ? <p className="text-sm text-white/70">{settings.contactEmail}</p> : null}
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="wrap flex flex-col items-center justify-between gap-2 py-4 text-xs text-white/55 sm:flex-row">
            <p>© {new Date().getFullYear()} {settings.businessName}. Masakan Rumahan, Rasa Istimewa.</p>
            <p>Jiput, Kabupaten Pandeglang, Banten</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
