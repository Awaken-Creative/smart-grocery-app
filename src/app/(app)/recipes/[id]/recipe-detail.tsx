"use client";

import { ArrowLeft, CalendarPlus, Clock, Copy, Heart, ListPlus, Minus, Pencil, Plus, Sparkles, Star, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { AddToListSheet } from "@/components/add-to-list-sheet";
import { useApp } from "@/components/app-context";
import { useAssistant } from "@/components/assistant/assistant-context";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Select, Sheet, Spinner } from "@/components/ui";
import { formatMoney, formatQuantity, recipeTotals, scaleIngredients } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { addDays, isoDate } from "@/lib/data/meals";
import { ingredientNutrition, loadRecipe, saveRecipe } from "@/lib/data/recipes";
import { useLive } from "@/lib/data/use-live";
import { SLOT_LABEL } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import { RecipeVisual } from "../recipe-visual";

const VERIFIED_SOURCES = new Set(["label", "usda", "open_food_facts"]);

export function RecipeDetail() {
  const { id } = useParams<{ id: string }>();
  const { userId, role } = useApp();
  const router = useRouter();
  const toast = useToast();
  const { open: openAssistant } = useAssistant();
  const r = useLive(() => loadRecipe(id, userId), [id, userId]);
  const [servings, setServings] = useState<number | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const data = r.data;
  const base = data?.recipe.servings ?? 1;
  const target = servings ?? base;

  const scaled = useMemo(() => {
    if (!data) return null;
    const ings = data.ingredients.map((i) => ({ ...i, estimatedCost: i.estimated_cost, nutrition: ingredientNutrition(i) }));
    const s = scaleIngredients(ings, base, target);
    return { ingredients: s, totals: recipeTotals(s, target) };
  }, [data, base, target]);

  if (r.loading) return <Spinner />;
  if (r.error) return <ErrorNote>{r.error}</ErrorNote>;
  if (!data || !scaled) return <EmptyState title="Recipe not found" body="It may have been deleted, or it's private to someone else." action={<Link href="/recipes"><Button>Back to recipes</Button></Link>} />;

  const { recipe, steps } = data;
  const canEdit = recipe.owner_id === userId || role === "owner" || role === "admin";
  const mins = (recipe.prep_minutes ?? 0) + (recipe.cook_minutes ?? 0);
  const withNutrition = data.ingredients.filter((i) => ingredientNutrition(i));
  const nutritionVerified = withNutrition.length > 0 && withNutrition.every((i) => i.nutrition_source && VERIFIED_SOURCES.has(i.nutrition_source));
  const n = scaled.totals.nutritionPerServing;
  const t = scaled.totals;

  async function toggleFavorite() {
    const sb = supabase();
    if (data!.favorite) await sb.from("recipe_favorites").delete().eq("recipe_id", id).eq("user_id", userId);
    else await sb.from("recipe_favorites").insert({ recipe_id: id, user_id: userId });
    r.reload();
  }

  async function rate(stars: number) {
    const { error } = await supabase().from("recipe_ratings").upsert({ recipe_id: id, user_id: userId, rating: stars, updated_at: new Date().toISOString() });
    if (error) toast(error.message); else r.reload();
  }

  async function duplicate() {
    setBusy(true);
    try {
      const newId = await saveRecipe(
        { ...recipe, id: undefined, title: `${recipe.title} (copy)`.slice(0, 140), source: "user", parent_recipe_id: recipe.id, visibility: "household" } as never,
        data!.ingredients.map((i) => ({ ...i, id: undefined, recipe_id: undefined })),
        steps,
      );
      toast("Copy saved");
      router.push(`/recipes/${newId}/edit`);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase().from("recipes").delete().eq("id", id);
    setBusy(false);
    if (error) { toast(error.message); return; }
    toast(`Deleted ${recipe.title}`);
    router.replace("/recipes");
  }

  return (
    <div className="pb-6">
      <div className="relative -mx-4 md:mx-0 md:mt-2">
        <RecipeVisual url={recipe.image_url} illustrative={recipe.image_is_illustrative} title={recipe.title} className="aspect-[16/10] md:rounded-3xl" />
        <div className="absolute inset-x-0 top-0 flex justify-between p-3 pt-[max(env(safe-area-inset-top),12px)]">
          <Button variant="secondary" size="icon" aria-label="Back" onClick={() => router.back()}><ArrowLeft className="h-5 w-5" /></Button>
          <Button variant="secondary" size="icon" aria-label={data.favorite ? "Remove from favorites" : "Add to favorites"} aria-pressed={data.favorite} onClick={toggleFavorite}>
            <Heart className={cn("h-5 w-5", data.favorite && "fill-danger text-danger")} />
          </Button>
        </div>
      </div>

      <div className="relative -mt-6 rounded-t-[28px] bg-bg pt-5 md:mt-4">
        <div className="mb-1 flex flex-wrap gap-1.5">
          {recipe.is_sample && <Badge>Sample recipe</Badge>}
          {recipe.source === "ai" && <Badge tone="info" title="Written by the Cartwise assistant. Check quantities and allergens.">AI-generated</Badge>}
          {recipe.visibility === "private" && <Badge>Private</Badge>}
          {recipe.difficulty && <Badge tone="brand">{recipe.difficulty}</Badge>}
        </div>
        <h1 className="text-[28px] font-bold leading-tight">{recipe.title}</h1>
        {recipe.description && <p className="mt-1 text-muted">{recipe.description}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-muted">
          {mins > 0 && <span className="flex items-center gap-1"><Clock className="h-4 w-4" aria-hidden />{recipe.prep_minutes ?? 0} prep · {recipe.cook_minutes ?? 0} cook</span>}
          <div className="flex items-center" role="group" aria-label="Your rating">
            {[1, 2, 3, 4, 5].map((s) => (
              <button key={s} type="button" onClick={() => rate(s)} aria-label={`Rate ${s} star${s > 1 ? "s" : ""}`} className="p-0.5">
                <Star className={cn("h-5 w-5", (data.myRating ?? 0) >= s ? "fill-warn text-warn" : "text-line")} />
              </button>
            ))}
          </div>
        </div>
        {(recipe.dietary_tags.length > 0 || recipe.allergens.length > 0) && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {recipe.dietary_tags.map((d) => <Badge key={d} tone="brand">{d}</Badge>)}
            {recipe.allergens.map((a) => <Badge key={a} tone="danger">Contains {a}</Badge>)}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Button variant="primary" onClick={() => setListOpen(true)}><ListPlus className="h-4 w-4" /> Add to list</Button>
          <Button variant="soft" onClick={() => setPlanOpen(true)}><CalendarPlus className="h-4 w-4" /> Plan it</Button>
          <Button variant="secondary" onClick={() => openAssistant({ prompt: `Help me with the recipe "${recipe.title}" (id ${recipe.id}). ` })}><Sparkles className="h-4 w-4" /> Adapt</Button>
          <Button variant="secondary" onClick={duplicate} loading={busy}><Copy className="h-4 w-4" /> Duplicate</Button>
        </div>

        <Card className="mt-5">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-semibold">Servings</p>
              {target !== base && <p className="text-xs text-muted">Recipe is written for {base}</p>}
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="icon" aria-label="Fewer servings" disabled={target <= 1} onClick={() => setServings(Math.max(1, target - 1))}><Minus className="h-4 w-4" /></Button>
              <span className="tabular w-10 text-center text-xl font-bold" aria-live="polite"><Users className="sr-only" />{formatQuantity(target)}</span>
              <Button variant="secondary" size="icon" aria-label="More servings" onClick={() => setServings(target + 1)}><Plus className="h-4 w-4" /></Button>
            </div>
          </div>
        </Card>

        <Card className="mt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-semibold">Nutrition per serving</p>
            {n && <Badge tone={nutritionVerified ? "brand" : "warn"} title={nutritionVerified ? "From product labels or USDA data" : "Some values are estimates or entered by hand"}>{nutritionVerified ? "From labels" : "Estimate"}</Badge>}
          </div>
          {n ? (
            <>
              <div className="grid grid-cols-4 gap-2 text-center">
                {[["Calories", Math.round(n.calories), ""], ["Protein", n.protein, "g"], ["Carbs", n.carbs, "g"], ["Fat", n.fat, "g"]].map(([label, v, u]) => (
                  <div key={label as string} className="rounded-2xl bg-surface-2 py-2.5">
                    <p className="tabular text-lg font-bold">{v}{u}</p>
                    <p className="text-xs text-muted">{label}</p>
                  </div>
                ))}
              </div>
              {t.missingNutritionCount > 0 && <p className="mt-2 text-xs text-muted">{t.missingNutritionCount} ingredient{t.missingNutritionCount > 1 ? "s have" : " has"} no nutrition data, so the real numbers are higher.</p>}
            </>
          ) : <p className="text-sm text-muted">No nutrition data yet. {canEdit && <Link href={`/recipes/${id}/edit`} className="font-semibold text-brand">Add it per ingredient</Link>}</p>}
        </Card>

        <Card className="mt-3 flex items-center justify-between">
          <div>
            <p className="font-semibold">Estimated cost</p>
            <p className="text-xs text-muted">{t.totalCost == null ? "Add ingredient costs to see this." : t.missingCostCount > 0 ? `${t.missingCostCount} ingredient${t.missingCostCount > 1 ? "s" : ""} without a cost` : "Based on costs entered for each ingredient"}</p>
          </div>
          {t.totalCost != null && (
            <div className="text-right">
              <p className="tabular text-lg font-bold">~{formatMoney(t.costPerServing!)}<span className="text-sm font-normal text-muted"> /serving</span></p>
              <p className="tabular text-xs text-muted">~{formatMoney(t.totalCost)} total</p>
            </div>
          )}
        </Card>

        <h2 className="mb-2 mt-6 text-xl font-bold">Ingredients</h2>
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {scaled.ingredients.map((i, k) => (
              <li key={i.id ?? k} className="flex items-baseline justify-between gap-3 px-4 py-3">
                <span>{i.name}{i.optional && <span className="text-muted"> (optional)</span>}{i.notes && <span className="block text-xs text-muted">{i.notes}</span>}</span>
                {i.quantity != null && <span className="tabular shrink-0 text-muted">{formatQuantity(i.quantity)}{i.unit ? ` ${i.unit}` : ""}</span>}
              </li>
            ))}
          </ul>
        </Card>

        {steps.length > 0 && (
          <>
            <h2 className="mb-2 mt-6 text-xl font-bold">Steps</h2>
            <ol className="flex flex-col gap-3">
              {steps.map((s, k) => (
                <li key={k} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-brand-ink">{k + 1}</span>
                  <p className="pt-0.5">{s}</p>
                </li>
              ))}
            </ol>
          </>
        )}

        {[["Storage", recipe.storage_instructions], ["Reheating", recipe.reheating_instructions], ["Substitutions", recipe.substitutions], ["Notes", recipe.personal_notes]].filter(([, v]) => v).map(([label, v]) => (
          <div key={label as string} className="mt-5">
            <h3 className="font-semibold">{label}</h3>
            <p className="whitespace-pre-wrap text-muted">{v}</p>
          </div>
        ))}

        {canEdit && (
          <div className="mt-8 flex gap-2">
            <Link href={`/recipes/${id}/edit`} className="flex-1"><Button variant="secondary" block><Pencil className="h-4 w-4" /> Edit</Button></Link>
            <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /> Delete</Button>
          </div>
        )}
      </div>

      <AddToListSheet open={listOpen} onClose={() => setListOpen(false)} title={`Add ingredients for ${formatQuantity(target)} servings`}
        items={scaled.ingredients.map((i, k) => ({ key: String(i.id ?? k), name: i.name, quantity: i.quantity, unit: i.unit, recipe_id: recipe.id, notes: `For ${recipe.title}` }))} />
      <PlanSheet open={planOpen} onClose={() => setPlanOpen(false)} recipeId={recipe.id} title={recipe.title} servings={target} />
      <Sheet open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this recipe?"
        footer={<div className="flex gap-2"><Button variant="secondary" block onClick={() => setConfirmDelete(false)}>Keep it</Button><Button variant="danger" block loading={busy} onClick={remove}>Delete</Button></div>}>
        <p className="text-muted">“{recipe.title}” will be removed for everyone in the household. Meals already planned with it keep their name but lose the link.</p>
      </Sheet>
    </div>
  );
}

function PlanSheet({ open, onClose, recipeId, title, servings }: { open: boolean; onClose: () => void; recipeId: string; title: string; servings: number }) {
  const { household } = useApp();
  const toast = useToast();
  const [date, setDate] = useState(() => isoDate(addDays(new Date(), 1)));
  const [slot, setSlot] = useState("dinner");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true); setError(null);
    const { error: e } = await supabase().from("meal_plan_entries").insert({ household_id: household.id, plan_date: date, slot, recipe_id: recipeId, title, servings });
    setBusy(false);
    if (e) { setError(e.message); return; }
    toast(`Planned for ${SLOT_LABEL[slot].toLowerCase()} on ${new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}`);
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Add to meal plan" footer={<Button block onClick={save} loading={busy}>Add to plan</Button>}>
      <div className="flex flex-col gap-3">
        <Field label="Day">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Field label="Meal">{(id) => (
          <Select id={id} value={slot} onChange={(e) => setSlot(e.target.value)}>
            {Object.entries(SLOT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}</Field>
        <p className="text-sm text-muted">{formatQuantity(servings)} servings, for the whole household. You can assign it to specific people in the meal plan.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}
