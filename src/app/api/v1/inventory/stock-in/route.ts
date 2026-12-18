import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requirePermission, getClientIp } from "@/lib/api";
import { stockInSchema } from "@/lib/validation";
import { prisma } from "@/lib/prisma";
import { stockIn } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("inventory.write");
  const body = await readJson(req, stockInSchema);
  const balance = await prisma.$transaction(async (tx) => {
    return stockIn(tx, {
      itemType: body.itemType, productId: body.productId ?? null, ingredientId: body.ingredientId ?? null,
      quantity: body.quantity, unitCost: body.unitCost, notes: body.notes || "Stok masuk manual",
      createdById: session.id, movementType: "IN",
    });
  });
  await writeAudit({
    userId: session.id, userName: session.name, action: "STOCK_IN", entity: "inventory_balance", entityId: balance.id,
    after: { itemType: body.itemType, quantity: body.quantity, unitCost: body.unitCost }, ip: getClientIp(req),
  });
  return ok(plain(balance), { status: 201 });
});
