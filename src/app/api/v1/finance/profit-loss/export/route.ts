import type { NextRequest } from "next/server";
import { apiHandler, requirePermission, parseRange, ApiError } from "@/lib/api";
import { profitLossTable } from "@/lib/reports";
import { exportTableToBuffer, EXPORT_MIME } from "@/lib/export";
import { ymdWIB } from "@/lib/format";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("finance.read");
  const sp = req.nextUrl.searchParams;
  const { from, to } = parseRange(sp, 30);
  const format = (sp.get("format") || "pdf").toLowerCase();
  if (!["csv", "xlsx", "pdf"].includes(format)) throw new ApiError("Format harus csv, xlsx, atau pdf.", 422, "INVALID_FORMAT");
  const groupBy = (["day", "week", "month"] as const).includes(sp.get("groupBy") as "day")
    ? (sp.get("groupBy") as "day" | "week" | "month") : "day";
  const table = await profitLossTable(from, to, groupBy);
  const buffer = await exportTableToBuffer(table, format as "csv" | "xlsx" | "pdf");
  const filename = `laba-rugi-${ymdWIB(from)}_${ymdWIB(new Date(to.getTime() - 1))}.${format}`;
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": EXPORT_MIME[format],
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
