import type { Metadata } from "next";
import { listCatalogProducts, listPublicCategories } from "@/lib/catalog";
import { CatalogFilters } from "@/components/store/CatalogFilters";
import { ProductCard } from "@/components/store/ProductCard";
import { EmptyState } from "@/components/ui/primitives";
import Link from "next/link";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Menu & Katalog",
  description: "Jelajahi menu Dapoer Bu Enong: makanan siap saji, gorengan, cemilan, kue & jajanan, paket makanan, dan minuman segar.",
};

type SearchParams = { search?: string; category?: string; sort?: string; promo?: string };

export default async function MenuPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const sort = sp.sort || "popular";
  const promo = sp.promo === "1";
  const [categories, products] = await Promise.all([
    listPublicCategories(),
    listCatalogProducts({ search: sp.search || undefined, category: sp.category || undefined, sort, promo }),
  ]);
  const activeCategory = categories.find((c) => c.slug === sp.category);

  return (
    <div className="wrap py-8">
      <div className="flex flex-col gap-3">
        <p className="eyebrow text-orange">Katalog Menu</p>
        <h1 className="font-display text-3xl font-black text-ink sm:text-4xl">
          {activeCategory ? activeCategory.name : promo ? "Menu Promo" : "Katalog Menu"}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-soft">
          {activeCategory?.description || (promo ? "Menu dengan harga spesial — hemat lebih banyak untuk pesanan Anda hari ini." : "Semua menu dibuat fresh di dapur kami. Pilih, tambahkan ke keranjang, dan nikmati diantar ke rumah.")}
        </p>
      </div>

      <div className="mt-6">
        <CatalogFilters
          categories={categories}
          initial={{ search: sp.search || "", category: sp.category || "", sort, promo }}
        />
      </div>

      <div className="mt-5 flex items-center justify-between text-sm text-ink-soft">
        <span><strong className="font-semibold text-ink">{products.length}</strong> menu ditemukan{sp.search ? ` untuk “${sp.search}”` : ""}</span>
        {promo ? <span className="badge border-orange/30 bg-orange/10 text-orange-dark">Hanya menu promo</span> : null}
      </div>

      {products.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="Belum ada menu yang cocok"
            description="Coba kata kunci lain, pilih kategori berbeda, atau reset filter untuk melihat semua menu."
            action={<Link href="/menu" className="btn btn-maroon btn-sm">Lihat Semua Menu</Link>}
          />
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {products.map((p, i) => <ProductCard key={p.id} product={p} eager={i < 4} />)}
        </div>
      )}
    </div>
  );
}
