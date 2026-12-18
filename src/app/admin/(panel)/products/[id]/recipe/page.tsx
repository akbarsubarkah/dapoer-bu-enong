import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRecipePayload } from "@/lib/recipe";
import { plain } from "@/lib/serialize";
import { RecipeEditor } from "@/components/admin/RecipeEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Resep Produk" };

export default async function RecipePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const payload = await getRecipePayload(id);
    return <RecipeEditor initial={plain(payload) as never} />;
  } catch {
    notFound();
  }
}
