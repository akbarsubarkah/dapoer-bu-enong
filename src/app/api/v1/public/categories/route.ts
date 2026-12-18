import { apiHandler, ok } from "@/lib/api";
import { listPublicCategories } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  return ok(await listPublicCategories());
});
