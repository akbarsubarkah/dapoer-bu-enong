import { apiHandler, ok, requirePermission } from "@/lib/api";
import { getInventoryOverview } from "@/lib/stock-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("inventory.read");
  const overview = await getInventoryOverview();
  return ok(plain(overview.lowStock));
});
