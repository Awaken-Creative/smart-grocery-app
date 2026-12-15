import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { EditRecipe } from "./edit-recipe";

export const metadata = { title: "Edit recipe" };

export default function EditRecipePage() {
  return <Suspense fallback={<Spinner />}><EditRecipe /></Suspense>;
}
