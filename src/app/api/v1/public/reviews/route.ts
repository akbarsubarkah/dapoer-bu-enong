import type { NextRequest } from "next/server";
import { apiHandler, ok, readJson, enforceRateLimit } from "@/lib/api";
import { reviewSchema } from "@/lib/validation";
import { createReview } from "@/lib/customer-service";
import { getSession } from "@/lib/auth";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async (req: NextRequest) => {
  enforceRateLimit(req, "review", 10, 60_000);
  const body = await readJson(req, reviewSchema);
  const session = await getSession();
  const review = await createReview(body, session ? { id: session.id, role: session.role } : null);
  return ok(plain(review), { status: 201 });
});
