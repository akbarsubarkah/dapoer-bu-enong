import { apiHandler, ok } from "@/lib/api";
import { getPublicSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  return ok(await getPublicSettings());
});
