import type { NextRequest } from "next/server";
import { createHash } from "node:crypto";
import {
  apiHandler, ok, readJson, requirePermission, parsePagination, pageMeta, getIdempotencyKey, handleIdempotent, ApiError,
} from "@/lib/api";
import { posOrderSchema } from "@/lib/validation";
import { createPosOrder, getPosTransactions } from "@/lib/order-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("pos");
  const sp = req.nextUrl.searchParams;
  const { page, limit } = parsePagination(sp, 15, 50);
  const date = sp.get("date") || undefined;
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ApiError("Format tanggal harus YYYY-MM-DD.", 422, "INVALID_DATE");
  const result = await getPosTransactions({ page, limit, date });
  return ok(plain(result.orders), { meta: pageMeta(result.total, page, limit) });
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("pos");
  const body = await readJson(req, posOrderSchema);
  const idempotencyKey = getIdempotencyKey(req);
  const requestHash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
  const { data, replayed } = await handleIdempotent({
    key: idempotencyKey, scope: "order.pos", requestHash,
    run: () => createPosOrder(body, { id: session.id, name: session.name, role: session.role }),
  });
  return ok(data, { status: 201, meta: replayed ? { idempotentReplay: true } : undefined });
});
