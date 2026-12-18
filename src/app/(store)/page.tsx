import Link from "next/link";
import { ArrowRight, BadgeCheck, Banknote, Clock, Heart, MapPin, MessageCircle, PackageCheck, ShieldCheck, Sparkles, Star, Truck } from "lucide-react";
import { getPublicSettings } from "@/lib/settings";
import { listFeaturedReviews, listPublicCategories, listCatalogProducts } from "@/lib/catalog";
import { formatRupiah, waLink } from "@/lib/format";
import { ProductCard } from "@/components/store/ProductCard";
import { SectionHeading } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

const STEPS = [
  { title: "Pilih menu favorit", desc: "Jelajahi makanan siap saji, gorengan, cemilan, paket hemat, dan minuman segar.", icon: Sparkles },
  { title: "Isi alamat & waktu antar", desc: "Tentukan zona pengiriman, patokan lokasi, dan minta diantar sekarang atau sesuai jadwal.", icon: MapPin },
  { title: "Bayar sesuai cara Anda", desc: "COD bayar di tempat, transfer bank, atau scan QRIS. Semua tercatat aman.", icon: Banknote },
  { title: "Lacak sampai tiba", desc: "Pantau status pesanan secara realtime dan terima notifikasi WhatsApp di setiap tahap.", icon: PackageCheck },
];

export default async function HomePage() {
  const [settings, categories, featured, newest, popular, reviews] = await Promise.all([
    getPublicSettings(),
    listPublicCategories(),
    listCatalogProducts({ featured: true, limit: 8 }),
    listCatalogProducts({ sort: "newest", limit: 4 }),
    listCatalogProducts({ sort: "popular", limit: 8 }),
    listFeaturedReviews(6),
  ]);

  const favMap = new Map<string, (typeof featured)[number]>();
  for (const p of [...featured, ...popular]) if (!favMap.has(p.id)) favMap.set(p.id, p);
  const favorites = Array.from(favMap.values()).slice(0, 8);
  const banner = settings.bannerUrl || "/images/hero.jpg";

  return (
    <div className="pb-4">
      {/* ── HERO ─────────────────────────────────────────────── */}
      <section className="wrap pt-5">
        <div className="relative overflow-hidden rounded-[2rem] border border-line bg-gradient-to-br from-cream via-[#fdf3e4] to-[#f8e2c5] shadow-sm">
          <div className="grid lg:grid-cols-[1.05fr_1fr]">
            <div className="relative z-10 flex flex-col justify-center gap-5 p-7 sm:p-11 lg:p-14">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`badge ${settings.isOpenNow ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-stone-200 bg-white/70 text-stone-500"}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${settings.isOpenNow ? "bg-emerald-500" : "bg-stone-400"}`} />
                  {settings.isOpenNow ? "Buka sekarang" : "Sedang tutup"} · {settings.hoursOpen}–{settings.hoursClose} WIB
                </span>
                <span className="badge border-orange/30 bg-white/70 text-orange-dark">
                  <MapPin className="h-3 w-3" /> Jiput, Pandeglang
                </span>
              </div>
              <div>
                <p className="eyebrow text-orange">{settings.businessName}</p>
                <h1 className="mt-2 font-display text-[34px] font-black leading-[1.06] text-ink sm:text-[44px] lg:text-[50px]">
                  Masakan Lezat, Cemilan Nikmat <span className="text-maroon">Langsung dari Dapur Kami</span>
                </h1>
              </div>
              <p className="max-w-lg text-[15px] leading-relaxed text-ink-soft">
                {settings.tagline} Dimasak fresh setiap hari dengan bahan pilihan, lalu diantar hangat oleh kurir kami sendiri ke rumah Anda.
              </p>
              <ul className="grid gap-2 text-sm font-semibold text-ink sm:grid-cols-3">
                {["Fresh & Higienis", "Rasa Istimewa", "Delivery Sendiri"].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <BadgeCheck className="h-4 w-4 text-leaf" /> {t}
                  </li>
                ))}
              </ul>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <Link href="/menu" className="btn btn-maroon btn-lg">
                  Pesan Sekarang <ArrowRight className="h-4 w-4" />
                </Link>
                <a href="#kategori" className="btn btn-outline btn-lg">Lihat Kategori</a>
              </div>
              <p className="text-xs text-ink-soft">
                Tanpa daftar akun atau login · Cukup pesan sebagai tamu · Pembayaran COD, transfer bank, atau QRIS
              </p>
            </div>
            <div className="relative min-h-[270px] lg:min-h-[470px]">
              { }
              <img src={banner} alt="Hidangan khas Dapoer Bu Enong" className="absolute inset-0 h-full w-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent lg:bg-gradient-to-r lg:from-[#fdf3e4] lg:via-transparent" />
              <div className="absolute bottom-5 right-5 max-w-[230px] rounded-2xl bg-maroon/95 px-4 py-3 text-white shadow-xl backdrop-blur">
                <p className="flex items-center gap-1.5 font-display text-lg font-black leading-tight">
                  Dari Jiput, untuk Anda <Heart className="h-4 w-4 fill-orange text-orange" />
                </p>
                <p className="mt-1 text-xs text-white/80">Diantar hangat oleh kurir Dapoer Bu Enong</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── TRUST STRIP ──────────────────────────────────────── */}
      <section className="wrap mt-6 grid gap-3 sm:grid-cols-3">
        {[
          { icon: Truck, title: "Delivery Sendiri", desc: "Kurir Dapoer Bu Enong mengantar ke area Jiput & sekitarnya." },
          { icon: ShieldCheck, title: "Pembayaran Aman", desc: "COD di tempat, transfer bank resmi, atau QRIS — pilih yang nyaman." },
          { icon: MessageCircle, title: "Notifikasi WhatsApp", desc: "Dapat kabar saat pesanan dikonfirmasi, diproses, dikirim, dan tiba." },
        ].map((f) => (
          <div key={f.title} className="card flex items-start gap-3.5 p-4.5" style={{ padding: "1.1rem" }}>
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cream text-maroon">
              <f.icon className="h-5 w-5" />
            </div>
            <div>
              <p className="font-bold text-ink">{f.title}</p>
              <p className="mt-0.5 text-sm leading-relaxed text-ink-soft">{f.desc}</p>
            </div>
          </div>
        ))}
      </section>

      {/* ── KATEGORI ─────────────────────────────────────────── */}
      <section id="kategori" className="wrap mt-14 scroll-mt-28">
        <SectionHeading
          eyebrow="Kategori Kami" title="Pilih Sesuai Selera"
          description="Dari makanan berat sampai camilan manis, semua dibuat di dapur sendiri."
          action={<Link href="/menu" className="btn btn-outline btn-sm">Lihat Semua <ArrowRight className="h-3.5 w-3.5" /></Link>}
        />
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((c) => (
            <Link
              key={c.id} href={`/menu?category=${c.slug}`}
              className="group flex flex-col items-center gap-2.5 rounded-2xl border border-line bg-white p-4 text-center transition hover:-translate-y-0.5 hover:border-orange/40 hover:shadow-md"
            >
              <div className="h-18 w-18 overflow-hidden rounded-full border-4 border-cream bg-cream" style={{ height: "4.5rem", width: "4.5rem" }}>
                {c.imageUrl ? (
                   
                  <img src={c.imageUrl} alt={c.name} className="h-full w-full object-cover transition duration-500 group-hover:scale-110" loading="lazy" />
                ) : (
                  <span className="flex h-full w-full items-center justify-center text-2xl">🍽️</span>
                )}
              </div>
              <div>
                <p className="text-sm font-bold leading-tight text-ink group-hover:text-maroon">{c.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-soft">{c.productCount} menu</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ── MENU FAVORIT ─────────────────────────────────────── */}
      <section className="wrap mt-14">
        <SectionHeading
          eyebrow="Menu Favorit" title="Paling Dicari di Dapur Kami"
          description="Rekomendasi pelanggan setia — ayam goreng renyah, nasi uduk gurih, dan gorengan hangat."
          action={<Link href="/menu?sort=popular" className="btn btn-outline btn-sm">Lihat Semua <ArrowRight className="h-3.5 w-3.5" /></Link>}
        />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {favorites.map((p, i) => <ProductCard key={p.id} product={p} eager={i < 4} />)}
        </div>
      </section>

      {/* ── MENU TERBARU ─────────────────────────────────────── */}
      <section className="wrap mt-14">
        <SectionHeading
          eyebrow="Menu Terbaru" title="Baru di Dapur"
          description="Kreasi dan paket terbaru yang baru saja kami tambahkan ke menu."
          action={<Link href="/menu?sort=newest" className="btn btn-outline btn-sm">Lihat Semua <ArrowRight className="h-3.5 w-3.5" /></Link>}
        />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {newest.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      {/* ── CARA PESAN & PENGIRIMAN ──────────────────────────── */}
      <section id="pengiriman" className="mt-16 bg-cream/70 py-14">
        <div className="wrap grid gap-8 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="eyebrow text-orange">Cara Pesan</p>
            <h2 className="mt-1 font-display text-2xl font-black text-ink sm:text-3xl">Empat Langkah, Pesanan Sampai di Rumah</h2>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {STEPS.map((s, idx) => (
                <div key={s.title} className="rounded-2xl border border-line bg-white p-4">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-maroon font-display text-sm font-black text-white">{idx + 1}</span>
                    <s.icon className="h-4 w-4 text-orange" />
                  </div>
                  <p className="mt-3 font-bold text-ink">{s.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-ink-soft">{s.desc}</p>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap gap-2.5">
              <Link href="/menu" className="btn btn-maroon">Mulai Pesan <ArrowRight className="h-4 w-4" /></Link>
              <a href={waLink(settings.whatsappNumber, "Halo Dapoer Bu Enong, saya ingin bertanya tentang menu dan pengiriman.")} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
                <MessageCircle className="h-4 w-4" /> Tanya via WhatsApp
              </a>
            </div>
          </div>

          <div className="card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="eyebrow text-orange">Area & Ongkos Kirim</p>
                <h3 className="mt-1 font-display text-xl font-black text-ink">Zona Pengiriman Kami</h3>
              </div>
              <Truck className="h-6 w-6 text-maroon" />
            </div>
            <div className="mt-4 overflow-hidden rounded-xl border border-line">
              <table className="w-full text-sm">
                <thead className="bg-cream text-left text-[11px] uppercase tracking-wide text-ink-soft">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Zona</th>
                    <th className="px-3 py-2 text-right font-semibold">Ongkir</th>
                    <th className="hidden px-3 py-2 text-right font-semibold sm:table-cell">Min. Order</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line bg-white">
                  {settings.zones.map((z) => (
                    <tr key={z.id}>
                      <td className="px-3 py-2.5">
                        <p className="font-semibold text-ink">{z.name}</p>
                        <p className="text-[11px] text-ink-soft">Kec. {z.kecamatan}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-maroon">{z.fee === 0 ? "Gratis" : formatRupiah(z.fee)}</td>
                      <td className="hidden px-3 py-2.5 text-right text-ink-soft sm:table-cell">{formatRupiah(z.minOrder)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-soft">
              Ongkir dihitung otomatis sesuai zona yang dipilih saat checkout. Gratis ongkir berlaku untuk zona tertentu dengan minimal belanja sesuai ketentuan.
              {settings.minOrder > 0 ? ` Minimal pemesanan ${formatRupiah(settings.minOrder)}.` : ""}
            </p>
            <div className="mt-4 flex items-start gap-2.5 rounded-xl bg-cream px-3.5 py-3 text-sm">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-maroon" />
              <div>
                <p className="font-semibold text-ink">Jam operasional: {settings.hoursOpen} – {settings.hoursClose} WIB</p>
                <p className="text-xs text-ink-soft">Pesanan di luar jam operasional tetap tercatat dan diproses saat dapur buka.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── TESTIMONI ────────────────────────────────────────── */}
      {reviews.length > 0 ? (
        <section className="wrap mt-14">
          <SectionHeading eyebrow="Kata Pelanggan" title="Cerita dari Meja Makan Mereka" description="Ulasan asli dari pelanggan yang sudah menerima pesanan." align="center" />
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {reviews.slice(0, 6).map((r) => (
              <figure key={r.id} className="card flex flex-col p-5">
                <div className="flex items-center gap-0.5 text-amber-500">
                  {Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-line"}`} />)}
                </div>
                <blockquote className="mt-3 flex-1 text-sm leading-relaxed text-ink">“{r.comment}”</blockquote>
                <figcaption className="mt-4 flex items-center gap-2.5 border-t border-line pt-3">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-maroon/10 text-xs font-bold text-maroon">{r.customerName.slice(0, 1).toUpperCase()}</span>
                  <span>
                    <span className="block text-sm font-semibold text-ink">{r.customerName}</span>
                    <span className="block text-[11px] text-ink-soft">Pembeli {r.productName}</span>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      ) : null}

      {/* ── TENTANG ──────────────────────────────────────────── */}
      <section id="tentang" className="wrap mt-16 scroll-mt-28">
        <div className="card grid overflow-hidden md:grid-cols-[1fr_1.05fr]">
          <div className="relative min-h-[240px]">
            { }
            <img src="/images/kategori-makanan.jpg" alt="Dapur Dapoer Bu Enong" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
            <div className="absolute inset-0 bg-gradient-to-t from-maroon/50 to-transparent" />
            <div className="absolute bottom-4 left-4 rounded-xl bg-white/95 px-3.5 py-2 text-xs font-semibold text-maroon shadow">
              Dimasak fresh setiap hari
            </div>
          </div>
          <div className="flex flex-col justify-center p-7 sm:p-10">
            <p className="eyebrow text-orange">Tentang Kami</p>
            <h2 className="mt-1 font-display text-2xl font-black text-ink sm:text-[30px]">Dimasak dengan Cinta, Disajikan Hangat</h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              {settings.businessName} lahir dari dapur rumah di Jiput dengan satu keyakinan sederhana: makanan rumahan yang jujur rasanya selalu punya tempat di hati.
              Kami memasak dengan bahan segar, resep keluarga, dan porsi yang mengenyangkan.
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              Dari ayam goreng bumbu rempah, nasi uduk komplit, sampai gorengan hangat dan es jeruk segar — semuanya disiapkan setelah Anda memesan.
              Kurir kami sendiri yang mengantar, jadi Anda tahu persis pesanan ditangani dengan baik.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              {["100% masakan rumahan", "Kurir sendiri", "Pesanan realtime", "Pembayaran fleksibel"].map((t) => (
                <span key={t} className="badge border-line bg-cream text-ink-soft">{t}</span>
              ))}
            </div>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link href="/menu" className="btn btn-maroon">Jelajahi Menu <ArrowRight className="h-4 w-4" /></Link>
              <a href={waLink(settings.whatsappNumber, "Halo Dapoer Bu Enong!")} target="_blank" rel="noopener noreferrer" className="btn btn-outline">
                <MessageCircle className="h-4 w-4" /> Hubungi Kami
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
