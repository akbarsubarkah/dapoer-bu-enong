import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parseRange } from "@/lib/api";
import { getInventoryReport } from "@/lib/reports";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("reports.read");
  const { from, to } = parseRange(req.nextUrl.searchParams, 30);
  return ok(plain(await getInventoryReport(from, to)));
});
