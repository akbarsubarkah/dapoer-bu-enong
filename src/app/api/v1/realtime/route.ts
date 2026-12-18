import type { NextRequest } from "next/server";
import { apiHandler, requireUser } from "@/lib/api";
import { sseResponse } from "@/lib/realtime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = apiHandler(async (req: NextRequest) => {
  await requireUser(["ADMIN"]);
  return sseResponse(req);
});
