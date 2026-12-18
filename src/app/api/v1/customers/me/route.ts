import type { NextRequest } from "next/server";
import { z } from "zod";
import { apiHandler, ok, readJson, requireUser } from "@/lib/api";
import { getAccountOverview, updateCustomerProfile } from "@/lib/customer-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(80).optional(),
  email: z.union([z.string().trim().email("Email tidak valid").max(120), z.null()]).optional(),
});

export const GET = apiHandler(async () => {
  const session = await requireUser(["CUSTOMER"]);
  return ok(plain(await getAccountOverview(session.id)));
});

export const PATCH = apiHandler(async (req: NextRequest) => {
  const session = await requireUser(["CUSTOMER"]);
  const body = await readJson(req, patchSchema);
  const updated = await updateCustomerProfile(session.id, body);
  return ok(plain(updated));
});
