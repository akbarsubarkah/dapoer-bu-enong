"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";

type Cat = { id: string; name: string; slug: string; productCount?: number };

export function CatalogFilters({
  categories, initial,
}: {
  categories: Cat[];
  initial: { search: string; category: string; sort: string; promo: boolean };
}) {
  const router = useRouter();
  const [search, setSearch] = useState(initial.search);

  useEffect(() => { setSearch(initial.search); }, [initial.search]);

  const navigate = (next: Partial<{ search: string; category: string; sort: string; promo: boolean }>) => {
    const state = { search, category: initial.category, sort: initial.sort, promo: initial.promo, ...next };
    const qs = new URLSearchParams();
    if (state.search.trim()) qs.set("search", state.search.trim());
    if (state.category) qs.set("category", state.category);
    if (state.sort && state.sort !== "popular") qs.set("sort", state.sort);
    if (state.promo) qs.set("promo", "1");
    const q = qs.toString();
    router.push(`/menu${q ? `?${q}` : ""}`);
  };

  const hasFilter = Boolean(initial.category || initial.promo || initial.search || (initial.sort && initial.sort !== "popular"));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <form
          onSubmit={(e) => { e.preventDefault(); navigate({ search }); }}
          className="relative flex-1"
        >
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft" />
          <input
            value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari ayam goreng, nasi uduk, cireng..." className="field !rounded-full !pl-10"
            aria-label="Cari menu"
          />
        </form>
        <div className="flex items-center gap-2">
          <div className="relative">
            <SlidersHorizontal className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft" />
            <select value={initial.sort || "popular"} onChange={(e) => navigate({ sort: e.target.value })} className="field !w-auto !rounded-full !py-2.5 !pl-9 !pr-9 text-[13px]" aria-label="Urutkan">
              <option value="popular">Terpopuler</option>
              <option value="newest">Terbaru</option>
              <option value="price_asc">Harga Termurah</option>
              <option value="price_desc">Harga Termahal</option>
              <option value="name">Nama A-Z</option>
            </select>
          </div>
        </div>
      </div>

      <div className="thin-scroll flex gap-2 overflow-x-auto pb-1">
        {categories.map((c) => (
          <button key={c.id} type="button" onClick={() => navigate({ category: c.slug })} className={cn("btn btn-sm shrink-0", initial.category === c.slug ? "btn-maroon" : "btn-outline")}>
            {c.name}
          </button>
        ))}
        {hasFilter ? (
          <button type="button" onClick={() => router.push("/menu")} className="btn btn-ghost btn-sm shrink-0 text-orange-dark">
            <X className="h-3.5 w-3.5" /> Reset
          </button>
        ) : null}
      </div>
    </div>
  );
}
