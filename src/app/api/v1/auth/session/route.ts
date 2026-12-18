import { apiHandler, ok } from "@/lib/api";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  const session = await getSession();
  return ok({ user: session });
});
