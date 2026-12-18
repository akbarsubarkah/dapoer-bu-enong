import { apiHandler, ok, requirePermission } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("products.read");
  return ok(plain(await prisma.unit.findMany({ orderBy: { name: "asc" } })));
});
