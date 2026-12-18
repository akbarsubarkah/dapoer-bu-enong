import type { NextRequest } from "next/server";
import { apiHandler, requirePermission, parseRange, ApiError } from "@/lib/api";
import {
  getInventoryReport, getPaymentsReport, getProductsReport, getSalesReport,
  inventoryTable, paymentsTable, productsTable, salesTable,
} from "@/lib/reports";
import { exportTableToBuffer, EXPORT_MIME, type ExportTable } from "@/lib/export";
import { ymdWIB } from "@/lib/format";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest) => {
  await requirePermission("reports.read");
  const sp = req.nextUrl.searchParams;
  const type = sp.get("type") || "sales";
  const format = (sp.get("format") || "csv").toLowerCase();
  if (!["csv", "xlsx", "pdf"].includes(format)) throw new ApiError("Format harus csv, xlsx, atau pdf.", 422, "INVALID_FORMAT");
  if (!["sales", "products", "inventory", "payments"].includes(type)) throw new ApiError("Tipe laporan tidak dikenal.", 422, "INVALID_TYPE");

  const { from, to } = parseRange(sp, 30);
  let table: ExportTable;
  if (type === "sales") table = salesTable(await getSalesReport(from, to));
  else if (type === "products") table = productsTable(await getProductsReport(from, to));
  else if (type === "inventory") table = inventoryTable(await getInventoryReport(from, to));
  else table = paymentsTable(await getPaymentsReport(from, to));

  const buffer = await exportTableToBuffer(table, format as "csv" | "xlsx" | "pdf");
  const filename = `laporan-${type}-${ymdWIB(from)}_${ymdWIB(new Date(to.getTime() - 1))}.${format}`;
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": EXPORT_MIME[format],
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
});
