import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parseRange } from "@/lib/api";
import { getFinanceSummary } from "@/lib/finance";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("finance.read");
  const { from, to } = parseRange(req.nextUrl.searchParams, 30);
  const summary = await getFinanceSummary(from, to);
  return ok(plain(summary));
});
