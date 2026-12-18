import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { CategoriesView } from "@/components/admin/CategoriesView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Kategori" };

export default async function AdminCategoriesPage() {
  const categories = await prisma.category.findMany({
    where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });
  const rows = categories.map((c) => ({
    id: c.id, name: c.name, slug: c.slug, description: c.description, imageUrl: c.imageUrl,
    sortOrder: c.sortOrder, isActive: c.isActive, productCount: c._count.products,
  }));
  return <CategoriesView initial={plain(rows)} />;
}
