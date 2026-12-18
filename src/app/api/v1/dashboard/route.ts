import { apiHandler, ok, requirePermission } from "@/lib/api";
import { getDashboardData } from "@/lib/finance";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("dashboard");
  return ok(plain(await getDashboardData()));
});
