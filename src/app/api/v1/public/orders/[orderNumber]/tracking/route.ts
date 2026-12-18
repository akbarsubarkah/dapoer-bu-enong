import type { NextRequest } from "next/server";
import { apiHandler, ok } from "@/lib/api";
import { getSession } from "@/lib/auth";
import { authorizeTrackingOrder } from "@/lib/payment-service";
import { getPublicSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async (req: NextRequest, ctx: { params: Promise<{ orderNumber: string }> }) => {
  const { orderNumber } = await ctx.params;
  const token = req.nextUrl.searchParams.get("token");
  const session = await getSession();
  const order = await authorizeTrackingOrder(orderNumber, token, session);
  const settings = await getPublicSettings();
  const safe = plain(order) as Record<string, unknown>;
  delete safe.guestToken;
  return ok({
    order: safe,
    paymentInstructions: {
      bankAccounts: settings.bankAccounts,
      qrisInfo: settings.qrisInfo,
      whatsappNumber: settings.whatsappNumber,
      businessName: settings.businessName,
    },
  });
});
