import { apiHandler, ok, requirePermission } from "@/lib/api";
import { listDeliveryStaff } from "@/lib/delivery-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("deliveries.read");
  return ok(plain(await listDeliveryStaff()));
});
