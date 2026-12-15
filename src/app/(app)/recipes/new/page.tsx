import { PageHeader } from "@/components/ui";
import { RecipeForm } from "../recipe-form";

export const metadata = { title: "New recipe" };

export default function NewRecipePage() {
  return (
    <div>
      <PageHeader title="New recipe" />
      <RecipeForm />
    </div>
  );
}
