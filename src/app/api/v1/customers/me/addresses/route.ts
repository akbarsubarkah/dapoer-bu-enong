import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, requireUser } from "@/lib/api";
import { addressSchema } from "@/lib/validation";
import { createCustomerAddress, listCustomerAddresses } from "@/lib/customer-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  const session = await requireUser(["CUSTOMER"]);
  return ok(plain(await listCustomerAddresses(session.id)));
});

export const POST = apiHandler(async (req: NextRequest) => {
  const session = await requireUser(["CUSTOMER"]);
  const body = await readJson(req, addressSchema);
  const created = await createCustomerAddress(session.id, body);
  return ok(plain(created), { status: 201 });
});
