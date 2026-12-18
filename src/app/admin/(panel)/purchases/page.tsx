import type { Metadata } from "next";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { toNum } from "@/lib/format";
import { PurchasesView } from "@/components/admin/PurchasesView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pembelian" };

export default async function AdminPurchasesPage() {
  const [suppliers, ingredients] = await Promise.all([
    prisma.supplier.findMany({ where: { deletedAt: null, isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.ingredient.findMany({ where: { deletedAt: null, isActive: true }, include: { unit: true }, orderBy: { name: "asc" } }),
  ]);
  return (
    <PurchasesView
      suppliers={plain(suppliers)}
      ingredients={plain(ingredients.map((i) => ({ id: i.id, name: i.name, unit: i.unit?.symbol || "unit", costPerUnit: toNum(i.costPerUnit) })))}
    />
  );
}
