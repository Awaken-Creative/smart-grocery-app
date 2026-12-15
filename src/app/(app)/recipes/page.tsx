import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { RecipeIndex } from "./recipe-index";

export const metadata = { title: "Recipes" };

export default function RecipesPage() {
  return <Suspense fallback={<Spinner />}><RecipeIndex /></Suspense>;
}
