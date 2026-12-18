import type { NextRequest } from "next/server";
import { apiHandler, ok, requirePermission, parseRange } from "@/lib/api";
import { getProfitLoss } from "@/lib/finance";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("finance.read");
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const groupBy = (["day", "week", "month"] as const).includes(sp.get("groupBy") as "day")
    ? (sp.get("groupBy") as "day" | "week" | "month") : "day";
  const report = await getProfitLoss(from, to, groupBy);
  return ok(plain(report));
});
