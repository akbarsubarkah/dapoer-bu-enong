import type { Metadata } from "next";
import { getInventoryOverview } from "@/lib/stock-service";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";
import { InventoryView } from "@/components/admin/InventoryView";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Persediaan" };

export default async function AdminInventoryPage() {
  const [overview, units] = await Promise.all([
    getInventoryOverview(),
    prisma.unit.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, symbol: true } }),
  ]);
  return <InventoryView initial={plain(overview) as never} units={units} />;
}
