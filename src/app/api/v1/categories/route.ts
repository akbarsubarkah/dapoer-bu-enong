import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, ApiError, getClientIp } from "@/lib/api";
import { categorySchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { slugify } from "@/lib/format";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("products.read");
  const includeInactive = req.nextUrl.searchParams.get("all") === "1";
  const categories = await prisma.category.findMany({
    where: { deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: { where: { deletedAt: null } } } } },
  });
  return ok(plain(categories.map((c) => ({ ...c, productCount: c._count.products, _count: undefined }))));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("products.write");
  const body = await readJson(req, categorySchema);
  let slug = slugify(body.name);
  for (let i = 2; i < 50; i++) {
    if (!(await prisma.category.findUnique({ where: { slug } }))) break;
    slug = `${slugify(body.name)}-${i}`;
  }
  if (await prisma.category.findUnique({ where: { slug } })) throw new ApiError("Nama kategori sudah dipakai.", 409, "CATEGORY_TAKEN");
  const created = await prisma.category.create({ data: { name: body.name.trim(), slug, description: body.description || null, imageUrl: body.imageUrl, sortOrder: body.sortOrder, isActive: body.isActive } });
  await writeAudit({ userId: session.id, userName: session.name, action: "CATEGORY_CREATE", entity: "category", entityId: created.id, after: { name: created.name }, ip: getClientIp(req) });
  return ok(plain(created), { status: 201 });
});
