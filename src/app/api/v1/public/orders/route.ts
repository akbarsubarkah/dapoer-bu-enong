import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";
import {
  apiHandler, ok, readJson, enforceRateLimit, getClientIp, getIdempotencyKey, handleIdempotent,
} from "@/lib/api";
import { onlineOrderSchema } from "@/lib/validation";
import { createOnlineOrder } from "@/lib/order-service";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  const perMin = Number(process.env.RATE_LIMIT_ORDER_PER_MIN || 10);
  enforceRateLimit(req, "create-order", Number.isFinite(perMin) ? perMin : 10, 60_000);

  const input = await readJson(req, onlineOrderSchema);
  const session = await getSession();
  const idempotencyKey = getIdempotencyKey(req);
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");

  const { data, replayed } = await handleIdempotent({
    key: idempotencyKey, scope: "order.online", requestHash,
    run: () => createOnlineOrder(input, { session: session ? { id: session.id, role: session.role } : null, ip: getClientIp(req) }),
  });
  return ok(data, { status: replayed ? 200 : 201, meta: replayed ? { idempotentReplay: true } : undefined });
});
