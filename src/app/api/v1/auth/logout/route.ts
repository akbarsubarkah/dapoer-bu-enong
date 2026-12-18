import { apiHandler, ok } from "@/lib/api";
import { destroySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const POST = apiHandler(async () => {
  await destroySession();
  return ok({ loggedOut: true });
});
