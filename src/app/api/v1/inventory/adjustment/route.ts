import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, getClientIp } from "@/lib/api";
import { adjustmentSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { adjustStock } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("inventory.write");
  const body = await readJson(req, adjustmentSchema);
  const balance = await prisma.$transaction(async (tx) => {
    return adjustStock(tx, {
      itemType: body.itemType, productId: body.productId ?? null, ingredientId: body.ingredientId ?? null,
      mode: body.mode, quantity: body.quantity, movementType: body.movementType, reason: body.reason, createdById: session.id,
    });
  });
  await writeAudit({
    userId: session.id, userName: session.name, action: "STOCK_ADJUST", entity: "inventory_balance", entityId: balance.id,
    after: { mode: body.mode, quantity: body.quantity, movementType: body.movementType, reason: body.reason }, ip: getClientIp(req),
  });
  return ok(plain(balance));
});
