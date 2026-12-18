import type { Metadata } from "next";
import { getPublicSettings } from "@/lib/settings";
import { plain } from "@/lib/serialize";
import { CheckoutForm } from "@/components/store/CheckoutForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const settings = await getPublicSettings();
  return <CheckoutForm settings={plain(settings)} />;
}
