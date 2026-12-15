import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recipeTotals, scaleIngredients } from "@/lib/calc";
import { ACTION_SCHEMAS, type ActionKind } from "./schemas";

type Tool = Anthropic.Beta.Messages.BetaTool;

const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: "object" as const, properties, required, additionalProperties: false });
const str = (description?: string) => ({ type: "string", ...(description ? { description } : {}) });
const numT = (description?: string) => ({ type: "number", ...(description ? { description } : {}) });
const strArr = { type: "array", items: { type: "string" } };

const itemSchema = obj({
  name: str(), quantity: numT(), unit: str("each, lb, oz, pack, bag, jar…"),
  estimated_price: numT("Only if you have a reasonable basis; it is stored and shown as an estimate."),
  category: str("One of the household's grocery categories, e.g. Produce, Beverages, Pantry"),
  notes: str(), optional: { type: "boolean" },
}, ["name", "quantity"]);

const ingredientSchema = obj({
  name: str(), quantity: numT(), unit: str(), estimated_cost: numT("Estimated cost of the amount used"),
  calories: numT(), protein_g: numT(), carbs_g: numT(), fat_g: numT(), fiber_g: numT(), notes: str(),
}, ["name"]);

export const TOOLS: Tool[] = [
  { name: "get_list_items", description: "Read the items on one grocery list, with quantities, prices and who added them.", input_schema: obj({ list_id: str() }, ["list_id"]) },
  { name: "search_recipes", description: "Search the household's saved recipes by words in the title, or list recent recipes when query is empty.", input_schema: obj({ query: str() }) },
  { name: "get_recipe", description: "Read one saved recipe: servings, ingredients with quantities, cost and nutrition where known, and steps.", input_schema: obj({ recipe_id: str() }, ["recipe_id"]) },
  { name: "get_meal_plan", description: "Read planned meals for a date range.", input_schema: obj({ start_date: str("YYYY-MM-DD"), days: numT("1-31") }, ["start_date", "days"]) },
  {
    name: "scale_recipe",
    description: "Deterministically scale a saved recipe to a new number of servings and compute per-serving cost and nutrition from its ingredient data. Always use this instead of doing the arithmetic yourself.",
    input_schema: obj({ recipe_id: str(), servings: numT() }, ["recipe_id", "servings"]),
  },
  {
    name: "calculate_totals",
    description: "Deterministically total cost and nutrition for a set of ingredients and divide by servings. Use it for recipes you are drafting so numbers are exact sums, not mental math.",
    input_schema: obj({ ingredients: { type: "array", items: ingredientSchema }, servings: numT() }, ["ingredients", "servings"]),
  },
  {
    name: "propose_add_items",
    description: "Propose adding items to an existing list (list_id) or a new list (new_list_name). Nothing changes until the user taps Apply. Never removes items.",
    input_schema: obj({ list_id: str(), new_list_name: str(), items: { type: "array", items: itemSchema }, summary: str("One sentence the user sees on the confirmation card") }, ["items", "summary"]),
  },
  {
    name: "propose_update_items",
    description: "Propose changing quantity, notes or estimated price of existing list items. Cannot delete. Nothing changes until the user taps Apply.",
    input_schema: obj({ list_id: str(), updates: { type: "array", items: obj({ item_id: str(), quantity: numT(), notes: str(), estimated_price: numT() }, ["item_id"]) }, summary: str() }, ["list_id", "updates", "summary"]),
  },
  {
    name: "propose_save_recipe",
    description: "Propose saving a new recipe (or a modified copy of one via based_on_recipe_id). Nutrition you provide is stored as an estimate. Nothing is saved until the user taps Apply. Returns an action id you can reference from propose_meal_plan.",
    input_schema: obj({
      recipe: obj({
        title: str(), description: str(), servings: numT(), prep_minutes: numT(), cook_minutes: numT(), difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
        meal_types: strArr, appliances: strArr, dietary_tags: strArr, allergens: strArr,
        storage_instructions: str(), reheating_instructions: str(), substitutions: str(),
      }, ["title", "servings"]),
      ingredients: { type: "array", items: ingredientSchema },
      steps: strArr,
      based_on_recipe_id: str(),
      summary: str(),
    }, ["recipe", "ingredients", "steps", "summary"]),
  },
  {
    name: "propose_meal_plan",
    description: "Propose meals for specific dates and slots. for_member_ids empty means the whole household. Use recipe_id for saved recipes or recipe_action_id for a recipe you proposed in this conversation. Nothing changes until the user taps Apply.",
    input_schema: obj({
      entries: { type: "array", items: obj({
        date: str("YYYY-MM-DD"), slot: { type: "string", enum: ["breakfast", "lunch", "dinner", "snack", "post_workout"] }, title: str(),
        recipe_id: str(), recipe_action_id: str(), servings: numT(), for_member_ids: strArr, notes: str(),
      }, ["date", "slot", "title"]) },
      summary: str(),
    }, ["entries", "summary"]),
  },
];

const PROPOSE: Record<string, ActionKind> = {
  propose_add_items: "add_items",
  propose_update_items: "update_items",
  propose_save_recipe: "save_recipe",
  propose_meal_plan: "meal_plan",
};

export interface ToolEnv {
  db: SupabaseClient;
  userId: string;
  householdId: string;
  conversationId: string;
  createdActions: string[];
}

const num = (v: unknown) => (v == null ? null : Number(v));

async function loadRecipeForCalc(db: SupabaseClient, recipeId: string) {
  const { data: r } = await db.from("recipes").select("id, title, servings").eq("id", recipeId).maybeSingle();
  if (!r) throw new Error("Recipe not found.");
  const { data: ings } = await db.from("recipe_ingredients").select("*").eq("recipe_id", recipeId).order("position");
  return {
    recipe: r,
    ingredients: (ings ?? []).map((i) => ({
      name: i.name as string, quantity: num(i.quantity), unit: i.unit as string | null, estimatedCost: num(i.estimated_cost),
      nutrition: i.calories == null && i.protein_g == null ? null : { calories: Number(i.calories ?? 0), protein: Number(i.protein_g ?? 0), carbs: Number(i.carbs_g ?? 0), fat: Number(i.fat_g ?? 0), fiber: Number(i.fiber_g ?? 0) },
      nutritionSource: i.nutrition_source as string | null,
    })),
  };
}

/** Runs one tool call. Returns JSON-serializable output for the model. */
export async function runTool(name: string, rawInput: unknown, env: ToolEnv): Promise<unknown> {
  const { db, householdId } = env;
  const input = (rawInput ?? {}) as Record<string, unknown>;

  if (name in PROPOSE) {
    const kind = PROPOSE[name];
    const { summary, ...payload } = input;
    const parsed = ACTION_SCHEMAS[kind].safeParse(payload);
    if (!parsed.success) return { error: "Invalid proposal", issues: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
    const { data, error } = await db.from("ai_pending_actions").insert({
      conversation_id: env.conversationId, user_id: env.userId, household_id: householdId, kind,
      summary: String(summary ?? "Suggested change").slice(0, 300), payload: parsed.data,
    }).select("id").single();
    if (error) return { error: error.message };
    env.createdActions.push(data.id);
    return { action_id: data.id, status: "awaiting_user_confirmation", note: "Shown to the user as a card with Apply and Dismiss. Do not say it is done." };
  }

  switch (name) {
    case "get_list_items": {
      const { data, error } = await db.from("grocery_list_items").select("id, name, brand, quantity, unit, estimated_price, estimated_price_source, actual_price, status, optional, notes, category:grocery_categories(name)")
        .eq("list_id", String(input.list_id)).order("created_at");
      if (error) return { error: error.message };
      return data;
    }
    case "search_recipes": {
      let q = db.from("recipes").select("id, title, servings, meal_types, prep_minutes, cook_minutes, dietary_tags, allergens, source").eq("household_id", householdId).order("updated_at", { ascending: false }).limit(25);
      if (input.query) q = q.ilike("title", `%${String(input.query).replace(/[%_]/g, "")}%`);
      const { data, error } = await q;
      return error ? { error: error.message } : data;
    }
    case "get_recipe": {
      const id = String(input.recipe_id);
      const [{ data: r }, { data: ings }, { data: steps }] = await Promise.all([
        db.from("recipes").select("*").eq("id", id).maybeSingle(),
        db.from("recipe_ingredients").select("name, quantity, unit, estimated_cost, calories, protein_g, carbs_g, fat_g, fiber_g, nutrition_source").eq("recipe_id", id).order("position"),
        db.from("recipe_instructions").select("body").eq("recipe_id", id).order("position"),
      ]);
      if (!r) return { error: "Recipe not found" };
      return { ...r, ingredients: ings, steps: (steps ?? []).map((s) => s.body) };
    }
    case "get_meal_plan": {
      const start = String(input.start_date);
      const days = Math.min(31, Math.max(1, Number(input.days) || 7));
      const [y, m, d] = start.split("-").map(Number);
      const end = new Date(y, m - 1, d + days);
      const endIso = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}`;
      const { data, error } = await db.from("meal_plan_entries").select("id, plan_date, slot, title, recipe_id, servings, assigned_to, status, notes")
        .eq("household_id", householdId).gte("plan_date", start).lt("plan_date", endIso).order("plan_date");
      return error ? { error: error.message } : data;
    }
    case "scale_recipe": {
      const { recipe, ingredients } = await loadRecipeForCalc(db, String(input.recipe_id));
      const to = Number(input.servings);
      const scaled = scaleIngredients(ingredients, Number(recipe.servings), to);
      const t = recipeTotals(scaled, to);
      return {
        title: recipe.title, from_servings: Number(recipe.servings), to_servings: to,
        ingredients: scaled.map((i) => ({ name: i.name, quantity: i.quantity, unit: i.unit, estimated_cost: i.estimatedCost })),
        total_cost: t.totalCost, cost_per_serving: t.costPerServing, ingredients_missing_cost: t.missingCostCount,
        nutrition_per_serving: t.nutritionPerServing, ingredients_missing_nutrition: t.missingNutritionCount,
        nutrition_is_estimate: ingredients.some((i) => i.nutritionSource === "estimated" || i.nutritionSource == null),
      };
    }
    case "calculate_totals": {
      const servings = Number(input.servings) || 1;
      const ings = (Array.isArray(input.ingredients) ? input.ingredients : []) as Record<string, unknown>[];
      const t = recipeTotals(ings.map((i) => ({
        name: String(i.name), quantity: num(i.quantity), unit: (i.unit as string) ?? null, estimatedCost: num(i.estimated_cost),
        nutrition: i.calories == null && i.protein_g == null ? null : { calories: Number(i.calories ?? 0), protein: Number(i.protein_g ?? 0), carbs: Number(i.carbs_g ?? 0), fat: Number(i.fat_g ?? 0), fiber: Number(i.fiber_g ?? 0) },
      })), servings);
      return t;
    }
    default:
      return { error: `Unknown tool ${name}` };
  }
}
