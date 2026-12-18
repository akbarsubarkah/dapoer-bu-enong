import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parsePagination, pageMeta } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("products.read");
  const sp = req.nextUrl.searchParams;
  const { page, limit, skip, take } = parsePagination(sp, 20, 100);
  const [total, reviews] = await Promise.all([
    prisma.review.count(),
    prisma.review.findMany({
      orderBy: { createdAt: "desc" }, skip, take,
      include: { product: { select: { name: true, slug: true } } },
    }),
  ]);
  return ok(plain(reviews), { meta: pageMeta(total, page, limit) });
});
