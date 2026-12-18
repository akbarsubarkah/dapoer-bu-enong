import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson } from "@/lib/api";
import { requireUser } from "@/lib/api";
import { addressSchema } from "@/lib/validation";
import { deleteCustomerAddress, updateCustomerAddress } from "@/lib/customer-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ addressId: string }> };

export const PATCH = apiHandler(async (req: NextRequest, ctx: Ctx) => {
  const session = await requireUser(["CUSTOMER"]);
  const { addressId } = await ctx.params;
  const body = await readJson(req, addressSchema.partial());
  return ok(plain(await updateCustomerAddress(session.id, addressId, body as Record<string, unknown>)));
});

export const DELETE = apiHandler(async (_req: NextRequest, ctx: Ctx) => {
  const session = await requireUser(["CUSTOMER"]);
  const { addressId } = await ctx.params;
  return ok(await deleteCustomerAddress(session.id, addressId));
});
