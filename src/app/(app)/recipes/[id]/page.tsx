import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { RecipeDetail } from "./recipe-detail";

export const metadata = { title: "Recipe" };

export default function RecipePage() {
  return <Suspense fallback={<Spinner />}><RecipeDetail /></Suspense>;
}
