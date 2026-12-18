import type { Metadata } from "next";
import { listAdminProducts } from "@/lib/catalog";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { ProductsView } from "@/components/admin/ProductsView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Produk" };

export default async function AdminProductsPage() {
  const [products, categories, units] = await Promise.all([
    listAdminProducts(),
    prisma.category.findMany({ where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true, isActive: true } }),
    prisma.unit.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, symbol: true } }),
  ]);
  return <ProductsView initialProducts={plain(products) as never} categories={categories} units={units} />;
}
