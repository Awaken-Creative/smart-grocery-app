"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { TagEditor } from "@/components/prefs/sections";
import { Button, Card, Chip, ErrorNote, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import type { FullRecipe, RecipeDraft } from "@/lib/data/recipes";
import { saveRecipe } from "@/lib/data/recipes";
import { APPLIANCES, DIET_TAGS, SLOT_LABEL } from "@/lib/labels";
import type { NutritionSource, RecipeIngredient } from "@/lib/types";

interface IngRow {
  key: string;
  name: string; quantity: string; unit: string; cost: string; notes: string; optional: boolean;
  calories: string; protein: string; carbs: string; fat: string; fiber: string;
  source: NutritionSource | null;
  original: string;
}

const s = (v: number | null | undefined) => (v == null ? "" : String(v));
const n = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
const nutritionKey = (r: IngRow) => [r.calories, r.protein, r.carbs, r.fat, r.fiber].join("|");

function rowFrom(i?: RecipeIngredient): IngRow {
  const r: IngRow = {
    key: crypto.randomUUID(), name: i?.name ?? "", quantity: s(i?.quantity), unit: i?.unit ?? "", cost: s(i?.estimated_cost), notes: i?.notes ?? "", optional: i?.optional ?? false,
    calories: s(i?.calories), protein: s(i?.protein_g), carbs: s(i?.carbs_g), fat: s(i?.fat_g), fiber: s(i?.fiber_g), source: i?.nutrition_source ?? null, original: "",
  };
  r.original = nutritionKey(r);
  return r;
}

export function RecipeForm({ existing }: { existing?: FullRecipe }) {
  const { household } = useApp();
  const router = useRouter();
  const rec = existing?.recipe;
  const [title, setTitle] = useState(rec?.title ?? "");
  const [description, setDescription] = useState(rec?.description ?? "");
  const [servings, setServings] = useState(s(rec?.servings ?? 4));
  const [prep, setPrep] = useState(s(rec?.prep_minutes));
  const [cook, setCook] = useState(s(rec?.cook_minutes));
  const [difficulty, setDifficulty] = useState(rec?.difficulty ?? "");
  const [isPrivate, setIsPrivate] = useState(rec?.visibility === "private");
  const [mealTypes, setMealTypes] = useState<string[]>(rec?.meal_types ?? []);
  const [tags, setTags] = useState<string[]>(rec?.dietary_tags ?? []);
  const [allergens, setAllergens] = useState<string[]>(rec?.allergens ?? []);
  const [appliances, setAppliances] = useState<string[]>(rec?.appliances ?? []);
  const [imageUrl, setImageUrl] = useState(rec?.image_url ?? "");
  const [illustrative, setIllustrative] = useState(rec?.image_is_illustrative ?? false);
  const [storage, setStorage] = useState(rec?.storage_instructions ?? "");
  const [reheat, setReheat] = useState(rec?.reheating_instructions ?? "");
  const [subs, setSubs] = useState(rec?.substitutions ?? "");
  const [notes, setNotes] = useState(rec?.personal_notes ?? "");
  const [rows, setRows] = useState<IngRow[]>(() => (existing?.ingredients.length ? existing.ingredients.map(rowFrom) : [rowFrom(), rowFrom(), rowFrom()]));
  const [steps, setSteps] = useState<string[]>(() => (existing?.steps.length ? existing.steps : ["", ""]));
  const [openNutrition, setOpenNutrition] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const setRow = (key: string, p: Partial<IngRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  async function submit() {
    setError(null);
    const ingredients = rows.filter((r) => r.name.trim());
    const cleanSteps = steps.map((x) => x.trim()).filter(Boolean);
    if (!title.trim()) return setError("Give the recipe a name.");
    if (!(Number(servings) > 0)) return setError("Servings must be more than zero.");
    if (ingredients.length === 0) return setError("Add at least one ingredient.");
    setBusy(true);
    try {
      const draft: RecipeDraft = {
        id: rec?.id, household_id: household.id, title: title.trim(), description: description.trim() || null,
        servings: Number(servings), prep_minutes: n(prep), cook_minutes: n(cook), difficulty: difficulty || null,
        visibility: isPrivate ? "private" : "household", meal_types: mealTypes, appliances, dietary_tags: tags, allergens,
        storage_instructions: storage.trim() || null, reheating_instructions: reheat.trim() || null, substitutions: subs.trim() || null,
        personal_notes: notes.trim() || null, image_url: imageUrl.trim() || null, image_is_illustrative: imageUrl.trim() ? illustrative : false,
        source: rec?.source === "sample" ? "user" : (rec?.source ?? "user"), source_url: rec?.source_url ?? null, parent_recipe_id: rec?.parent_recipe_id ?? null,
      };
      const ings: RecipeIngredient[] = ingredients.map((r) => {
        const hasNutrition = [r.calories, r.protein, r.carbs, r.fat].some((v) => v.trim() !== "");
        const changed = nutritionKey(r) !== r.original;
        return {
          name: r.name.trim(), quantity: n(r.quantity), unit: r.unit.trim() || null, estimated_cost: n(r.cost), notes: r.notes.trim() || null, optional: r.optional,
          calories: n(r.calories), protein_g: n(r.protein), carbs_g: n(r.carbs), fat_g: n(r.fat), fiber_g: n(r.fiber),
          // Numbers typed here are "manual"; untouched values keep their original source (e.g. an AI estimate).
          nutrition_source: !hasNutrition ? null : changed ? "manual" : (r.source ?? "manual"),
        };
      });
      const id = await saveRecipe(draft, ings, cleanSteps);
      router.replace(`/recipes/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <Card className="flex flex-col gap-3">
        <Field label="Recipe name">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={140} placeholder="Sheet-pan chicken and veggies" />}</Field>
        <Field label="Short description">{(id) => <Textarea id={id} value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />}</Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Servings">{(id) => <Input id={id} inputMode="decimal" value={servings} onChange={(e) => setServings(e.target.value)} />}</Field>
          <Field label="Prep (min)">{(id) => <Input id={id} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value)} />}</Field>
          <Field label="Cook (min)">{(id) => <Input id={id} inputMode="numeric" value={cook} onChange={(e) => setCook(e.target.value)} />}</Field>
        </div>
        <Field label="Difficulty">{(id) => (
          <Select id={id} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
            <option value="">Not set</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
          </Select>
        )}</Field>
        <div>
          <p className="mb-1.5 text-sm font-medium">Meal type</p>
          <div className="flex flex-wrap gap-2">{Object.entries(SLOT_LABEL).map(([k, v]) => <Chip key={k} selected={mealTypes.includes(k)} onClick={() => toggle(mealTypes, setMealTypes, k)}>{v}</Chip>)}</div>
        </div>
        <Switch checked={isPrivate} onChange={setIsPrivate} label="Private recipe" description="Only you can see it. Otherwise the whole household can." />
      </Card>

      <section>
        <h2 className="mb-2 text-lg font-bold">Ingredients</h2>
        <div className="flex flex-col gap-2">
          {rows.map((r, k) => (
            <Card key={r.key} className="flex flex-col gap-2 p-3">
              <div className="flex gap-2">
                <Input aria-label={`Ingredient ${k + 1} name`} value={r.name} onChange={(e) => setRow(r.key, { name: e.target.value })} placeholder="Ingredient" className="flex-1" />
                <Button variant="ghost" size="icon" aria-label={`Remove ingredient ${k + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 className="h-4 w-4" /></Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Input aria-label="Quantity" inputMode="decimal" value={r.quantity} onChange={(e) => setRow(r.key, { quantity: e.target.value })} placeholder="Qty" />
                <Input aria-label="Unit" value={r.unit} onChange={(e) => setRow(r.key, { unit: e.target.value })} placeholder="cup, lb…" />
                <Input aria-label="Estimated cost of the amount used" inputMode="decimal" value={r.cost} onChange={(e) => setRow(r.key, { cost: e.target.value })} placeholder="Cost $" />
              </div>
              <button type="button" className="flex items-center gap-1 self-start text-sm font-semibold text-brand" aria-expanded={openNutrition === r.key} onClick={() => setOpenNutrition(openNutrition === r.key ? null : r.key)}>
                Nutrition for this amount <ChevronDown className="h-4 w-4" />
              </button>
              {openNutrition === r.key && (
                <div className="grid grid-cols-5 gap-1.5">
                  {([["calories", "kcal"], ["protein", "Protein g"], ["carbs", "Carbs g"], ["fat", "Fat g"], ["fiber", "Fiber g"]] as const).map(([f, label]) => (
                    <label key={f} className="text-[11px] text-muted">{label}
                      <Input inputMode="decimal" value={r[f]} onChange={(e) => setRow(r.key, { [f]: e.target.value })} className="h-9 px-2 text-sm" />
                    </label>
                  ))}
                </div>
              )}
            </Card>
          ))}
          <Button variant="soft" onClick={() => setRows((rs) => [...rs, rowFrom()])}><Plus className="h-4 w-4" /> Add ingredient</Button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Steps</h2>
        <div className="flex flex-col gap-2">
          {steps.map((st, k) => (
            <div key={k} className="flex items-start gap-2">
              <span className="mt-2.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-brand-ink">{k + 1}</span>
              <Textarea aria-label={`Step ${k + 1}`} value={st} rows={2} onChange={(e) => setSteps((ss) => ss.map((x, j) => (j === k ? e.target.value : x)))} className="flex-1" />
              <Button variant="ghost" size="icon" aria-label={`Remove step ${k + 1}`} onClick={() => setSteps((ss) => ss.filter((_, j) => j !== k))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button variant="soft" onClick={() => setSteps((ss) => [...ss, ""])}><Plus className="h-4 w-4" /> Add step</Button>
        </div>
      </section>

      <Card className="flex flex-col gap-3">
        <TagEditor label="Diet tags" values={tags} onChange={setTags} placeholder="e.g. High protein" hint={`Common: ${DIET_TAGS.slice(0, 5).join(", ")}`} />
        <TagEditor label="Contains allergens" values={allergens} onChange={setAllergens} placeholder="e.g. peanuts, dairy" hint="Shown as a warning on the recipe." />
        <div>
          <p className="mb-1.5 text-sm font-medium">Equipment needed</p>
          <div className="flex flex-wrap gap-2">{APPLIANCES.map((a) => <Chip key={a} selected={appliances.includes(a)} onClick={() => toggle(appliances, setAppliances, a)}>{a}</Chip>)}</div>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <Field label="Photo link (optional)" hint="Paste an image address. Leave empty to show a plain tile.">{(id) => <Input id={id} type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" />}</Field>
        {imageUrl.trim() && <Switch checked={illustrative} onChange={setIllustrative} label="This photo isn't of this exact dish" description="Labels it as illustrative." />}
        <Field label="Storage">{(id) => <Textarea id={id} value={storage} onChange={(e) => setStorage(e.target.value)} rows={2} placeholder="Keeps 4 days in the fridge" />}</Field>
        <Field label="Reheating">{(id) => <Textarea id={id} value={reheat} onChange={(e) => setReheat(e.target.value)} rows={2} />}</Field>
        <Field label="Substitutions">{(id) => <Textarea id={id} value={subs} onChange={(e) => setSubs(e.target.value)} rows={2} />}</Field>
        <Field label="Your notes">{(id) => <Textarea id={id} value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />}</Field>
      </Card>

      {error && <ErrorNote>{error}</ErrorNote>}
      <div className="pb-safe sticky bottom-20 flex gap-2 md:bottom-4">
        <Button variant="secondary" onClick={() => router.back()}>Cancel</Button>
        <Button block onClick={submit} loading={busy}>{rec ? "Save changes" : "Save recipe"}</Button>
      </div>
    </div>
  );
}
