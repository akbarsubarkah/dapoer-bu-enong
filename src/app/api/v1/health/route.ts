import { apiHandler, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  let db = "ok";
  try { await prisma.$queryRaw`SELECT 1`; } catch { db = "error"; }
  return ok({ status: db === "ok" ? "ok" : "degraded", db, time: new Date().toISOString() }, { status: db === "ok" ? 200 : 503 });
});
