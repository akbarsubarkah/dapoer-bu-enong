import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Clock, Flame, PackageCheck, Star, Store, Truck } from "lucide-react";
import { getCatalogProduct, listCatalogProducts } from "@/lib/catalog";
import { getPublicSettings } from "@/lib/settings";
import { formatDateTimeWIB, formatRupiah } from "@/lib/format";
import { ProductGallery } from "@/components/store/ProductGallery";
import { ProductOrderPanel } from "@/components/store/ProductOrderPanel";
import { ProductCard } from "@/components/store/ProductCard";
import { SectionHeading } from "@/components/ui/primitives";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const p = await getCatalogProduct(slug);
  if (!p) return { title: "Produk tidak ditemukan" };
  return { title: p.name, description: p.description.slice(0, 160) };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, settings] = await Promise.all([getCatalogProduct(slug), getPublicSettings()]);
  if (!product) notFound();

  const related = (await listCatalogProducts({ category: product.categorySlug, limit: 6 })).filter((p) => p.id !== product.id).slice(0, 4);
  const galleryImages = product.images.length > 0 ? product.images : product.imageUrl ? [{ id: "main", url: product.imageUrl, alt: product.name }] : [];

  return (
    <div className="wrap py-6 sm:py-8">
      <nav className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft" aria-label="Breadcrumb">
        <Link href="/" className="hover:text-maroon">Beranda</Link>
        <ChevronRight className="h-3 w-3" />
        <Link href="/menu" className="hover:text-maroon">Menu</Link>
        <ChevronRight className="h-3 w-3" />
        <Link href={`/menu?category=${product.categorySlug}`} className="hover:text-maroon">{product.categoryName}</Link>
        <ChevronRight className="h-3 w-3" />
        <span className="font-semibold text-ink">{product.name}</span>
      </nav>

      <div className="mt-5 grid gap-8 lg:grid-cols-2 lg:gap-12">
        <ProductGallery images={galleryImages} name={product.name} />

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/menu?category=${product.categorySlug}`} className="badge border-orange/30 bg-orange/10 text-orange-dark">{product.categoryName}</Link>
            {product.isPromo ? <span className="badge border-rose-200 bg-rose-50 text-rose-700">Hemat {formatRupiah(product.priceSell - product.effectivePrice)}</span> : null}
            {product.isFeatured ? <span className="badge border-amber-200 bg-amber-50 text-amber-700">Favorit</span> : null}
          </div>
          <h1 className="mt-3 font-display text-3xl font-black text-ink sm:text-[38px]">{product.name}</h1>
          <div className="mt-2.5 flex flex-wrap items-center gap-4 text-sm text-ink-soft">
            <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" /> {product.ratingAvg > 0 ? product.ratingAvg.toFixed(1) : "Belum ada rating"}
              {product.ratingCount > 0 ? <span className="font-normal text-ink-soft">({product.ratingCount} ulasan)</span> : null}
            </span>
            {product.soldCount > 0 ? <span className="inline-flex items-center gap-1"><Flame className="h-4 w-4 text-orange" /> {product.soldCount} terjual</span> : null}
            <span className="inline-flex items-center gap-1"><Clock className="h-4 w-4 text-maroon" /> ± {product.prepTimeMinutes} menit</span>
          </div>

          <p className="mt-4 text-[15px] leading-relaxed text-ink-soft">{product.description}</p>

          <div className="mt-5 flex flex-wrap items-end gap-3 border-y border-line py-4">
            <span className="font-display text-[34px] font-black leading-none text-maroon">{formatRupiah(product.effectivePrice)}</span>
            {product.isPromo ? <span className="pb-1 text-base text-ink-soft line-through">{formatRupiah(product.priceSell)}</span> : null}
            <span className="pb-1.5 text-xs text-ink-soft">/ {product.unit}</span>
            {product.inStock ? (
              <span className="badge ml-auto border-emerald-200 bg-emerald-50 text-emerald-700"><PackageCheck className="h-3 w-3" /> Tersedia</span>
            ) : (
              <span className="badge ml-auto border-rose-200 bg-rose-50 text-rose-700">Stok habis</span>
            )}
          </div>
          {product.trackStock && product.stockQty > 0 && product.stockQty <= 5 ? (
            <p className="mt-2 text-xs font-semibold text-orange-dark">Tersisa {product.stockQty} {product.unit} — segera pesan sebelum habis.</p>
          ) : null}

          <div className="mt-5">
            <ProductOrderPanel
              product={{
                id: product.id, slug: product.slug, name: product.name, imageUrl: product.imageUrl, unit: product.unit,
                effectivePrice: product.effectivePrice, variants: product.variants, inStock: product.inStock,
                stockQty: product.stockQty, trackStock: product.trackStock,
              }}
              whatsappNumber={settings.whatsappNumber}
            />
          </div>

          <div className="mt-6 grid gap-2 rounded-2xl border border-line bg-white p-4 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2"><Truck className="mt-0.5 h-4 w-4 shrink-0 text-orange" /><span><strong className="font-semibold">Delivery sendiri</strong><br /><span className="text-xs text-ink-soft">Diantar kurir Dapoer Bu Enong</span></span></div>
            <div className="flex items-start gap-2"><Store className="mt-0.5 h-4 w-4 shrink-0 text-orange" /><span><strong className="font-semibold">Dimasak setelah dipesan</strong><br /><span className="text-xs text-ink-soft">Estimasi siap ± {product.prepTimeMinutes} menit</span></span></div>
          </div>
        </div>
      </div>

      {/* Ulasan */}
      <section className="mt-14">
        <SectionHeading
          eyebrow="Ulasan Produk" title={product.reviews.length > 0 ? `Apa Kata Pelanggan tentang ${product.name}` : "Belum Ada Ulasan"}
          description={product.reviews.length === 0 ? "Jadilah yang pertama memberi ulasan setelah pesanan Anda selesai." : undefined}
        />
        {product.reviews.length > 0 ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {product.reviews.map((r) => (
              <figure key={r.id} className="card p-4">
                <div className="flex items-center gap-0.5 text-amber-500">
                  {Array.from({ length: 5 }).map((_, i) => <Star key={i} className={`h-3.5 w-3.5 ${i < r.rating ? "fill-amber-400 text-amber-400" : "text-line"}`} />)}
                </div>
                {r.comment ? <blockquote className="mt-2 text-sm leading-relaxed text-ink">“{r.comment}”</blockquote> : null}
                <figcaption className="mt-3 flex items-center justify-between text-xs text-ink-soft">
                  <span className="font-semibold text-ink">{r.customerName}</span>
                  <span>{formatDateTimeWIB(r.createdAt)}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        ) : null}
      </section>

      {related.length > 0 ? (
        <section className="mt-14">
          <SectionHeading eyebrow="Lainnya dari Kategori Ini" title="Mungkin Anda juga suka" action={<Link href={`/menu?category=${product.categorySlug}`} className="btn btn-outline btn-sm">Lihat Semua</Link>} />
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {related.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </section>
      ) : null}
    </div>
  );
}
