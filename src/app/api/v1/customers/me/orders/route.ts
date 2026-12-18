import { apiHandler, ok, requireUser } from "@/lib/api";
import { listCustomerOrders } from "@/lib/customer-service";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  const session = await requireUser(["CUSTOMER"]);
  return ok(plain(await listCustomerOrders(session.id)));
});
