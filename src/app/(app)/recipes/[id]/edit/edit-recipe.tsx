"use client";

import { useParams } from "next/navigation";
import { useApp } from "@/components/app-context";
import { EmptyState, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { loadRecipe } from "@/lib/data/recipes";
import { useLive } from "@/lib/data/use-live";
import { RecipeForm } from "../../recipe-form";

export function EditRecipe() {
  const { id } = useParams<{ id: string }>();
  const { userId, role } = useApp();
  const r = useLive(() => loadRecipe(id, userId), [id, userId]);
  if (r.loading) return <Spinner />;
  if (r.error) return <ErrorNote>{r.error}</ErrorNote>;
  if (!r.data) return <EmptyState title="Recipe not found" />;
  const canEdit = r.data.recipe.owner_id === userId || role === "owner" || role === "admin";
  if (!canEdit) return <EmptyState title="You can't edit this recipe" body="Only the person who added it or a household admin can. You can duplicate it and edit your copy." />;
  return (
    <div>
      <PageHeader title="Edit recipe" />
      <RecipeForm key={r.data.recipe.id} existing={r.data} />
    </div>
  );
}
