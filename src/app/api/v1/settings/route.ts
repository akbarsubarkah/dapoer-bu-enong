import type { NextRequest } from "next/server";
import type { Prisma } from "@prisma/client";
import { apiHandler, ok, readJson, requirePermission, getClientIp } from "@/lib/api";
import { settingsUpdateSchema } from "@/lib/validation";
import { getSettings, parseBankAccounts, parseQrisInfo, parseSocialMedia } from "@/lib/settings";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/format";
import { plain } from "@/lib/serialize";
import { writeAudit } from "@/lib/audit";

export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  await requirePermission("settings.read");
  const settings = await getSettings();
  const zones = await prisma.deliveryZone.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return ok(plain({ ...settings, zones }));
});

export const PATCH = apiHandler(async (req: NextRequest) => {
  const session = await requirePermission("settings.write");
  const body = await readJson(req, settingsUpdateSchema);
  const before = await getSettings();

  const data: Prisma.BusinessSettingUpdateInput = { updatedBy: session.name };
  const direct = [
    "businessName", "tagline", "logoUrl", "bannerUrl", "address", "contactEmail", "contactPhone",
    "hoursOpen", "hoursClose", "storeStatusMode", "minOrder", "deliveryRadiusKm", "cancellationPolicy",
  ] as const;
  for (const f of direct) {
    if (body[f] !== undefined) (data as Record<string, unknown>)[f] = body[f];
  }
  if (body.whatsappNumber !== undefined) data.whatsappNumber = normalizePhone(body.whatsappNumber);
  if (body.operatingDays !== undefined) data.operatingDays = body.operatingDays as Prisma.InputJsonValue;
  if (body.holidays !== undefined) data.holidays = body.holidays as Prisma.InputJsonValue;
  if (body.bankAccounts !== undefined) data.bankAccounts = body.bankAccounts as Prisma.InputJsonValue;
  if (body.qrisInfo !== undefined) data.qrisInfo = body.qrisInfo as Prisma.InputJsonValue;
  if (body.socialMedia !== undefined) data.socialMedia = body.socialMedia as Prisma.InputJsonValue;

  const updated = await prisma.businessSetting.update({ where: { id: "default" }, data });
  await writeAudit({
    userId: session.id, userName: session.name, action: "SETTINGS_UPDATE", entity: "business_settings", entityId: "default",
    before: { businessName: before.businessName, whatsappNumber: before.whatsappNumber }, after: { businessName: updated.businessName, whatsappNumber: updated.whatsappNumber }, ip: getClientIp(req),
  });
  return ok(plain({ ...updated, bankAccounts: parseBankAccounts(updated.bankAccounts), qrisInfo: parseQrisInfo(updated.qrisInfo), socialMedia: parseSocialMedia(updated.socialMedia) }));
});
