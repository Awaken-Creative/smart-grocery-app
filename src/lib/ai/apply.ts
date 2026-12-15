import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ACTION_SCHEMAS, type ActionKind } from "./schemas";

export interface ApplyResult {
  message: string;
  link?: string;
  recipe_id?: string;
  list_id?: string;
}

function categoryMatcher(categories: { id: string; name: string }[]) {
  return (name?: string | null) => {
    if (!name) return null;
    const n = name.toLowerCase();
    return categories.find((c) => c.name.toLowerCase() === n)?.id
      ?? categories.find((c) => c.name.toLowerCase().includes(n) || n.includes(c.name.toLowerCase().split(" ")[0]))?.id
      ?? null;
  };
}

/**
 * Apply an action the user confirmed. Runs with the user's own Supabase client,
 * so row-level security applies exactly as if they made the change by hand.
 * No action deletes anything.
 */
export async function applyAction(db: SupabaseClient, userId: string, householdId: string, actionId: string): Promise<ApplyResult> {
  const { data: action, error } = await db.from("ai_pending_actions").select("*").eq("id", actionId).single();
  if (error || !action) throw new Error("That suggestion no longer exists.");
  if (action.status === "applied") return (action.result ?? { message: "Already applied." }) as ApplyResult;
  if (action.status !== "pending") throw new Error("That suggestion was dismissed.");
  if (action.household_id !== householdId) throw new Error("That suggestion belongs to a different household.");
  const kind = action.kind as ActionKind;
  const schema = ACTION_SCHEMAS[kind];
  if (!schema) throw new Error("Unknown action.");
  const payload = schema.parse(action.payload);
  let result: ApplyResult;

  try {
    if (kind === "add_items") {
      const p = payload as import("zod").infer<typeof ACTION_SCHEMAS.add_items>;
      let listId = p.list_id ?? null;
      if (!listId) {
        const { data: l, error: e } = await db.from("grocery_lists").insert({ household_id: householdId, owner_id: userId, name: p.new_list_name, kind: "custom" }).select("id").single();
        if (e) throw e;
        listId = l.id;
      }
      const { data: list, error: lErr } = await db.from("grocery_lists").select("id, household_id, name").eq("id", listId).single();
      if (lErr || !list) throw new Error("List not found.");
      const { data: cats } = await db.from("grocery_categories").select("id, name").eq("household_id", householdId);
      const match = categoryMatcher(cats ?? []);
      const rows = p.items.map((i) => ({
        list_id: list.id, household_id: householdId, name: i.name, quantity: i.quantity, unit: i.unit ?? null,
        estimated_price: i.estimated_price ?? null, estimated_price_source: i.estimated_price != null ? "estimated" : null,
        category_id: match(i.category) ?? match("Other"), notes: i.notes ?? null, optional: i.optional ?? false,
      }));
      const { error: iErr } = await db.from("grocery_list_items").insert(rows);
      if (iErr) throw iErr;
      result = { message: `Added ${rows.length} item${rows.length === 1 ? "" : "s"} to ${list.name}.`, link: `/shop/list/${list.id}`, list_id: list.id };
    } else if (kind === "update_items") {
      const p = payload as import("zod").infer<typeof ACTION_SCHEMAS.update_items>;
      for (const u of p.updates) {
        const patch: Record<string, unknown> = {};
        if (u.quantity != null) patch.quantity = u.quantity;
        if (u.notes != null) patch.notes = u.notes;
        if (u.estimated_price != null) { patch.estimated_price = u.estimated_price; patch.estimated_price_source = "estimated"; }
        if (Object.keys(patch).length === 0) continue;
        const { error: e } = await db.from("grocery_list_items").update(patch).eq("id", u.item_id).eq("list_id", p.list_id);
        if (e) throw e;
      }
      result = { message: `Updated ${p.updates.length} item${p.updates.length === 1 ? "" : "s"}.`, link: `/shop/list/${p.list_id}`, list_id: p.list_id };
    } else if (kind === "save_recipe") {
      const p = payload as import("zod").infer<typeof ACTION_SCHEMAS.save_recipe>;
      const { data: rid, error: e } = await db.rpc("save_recipe", {
        p_recipe: { ...p.recipe, household_id: householdId, source: "ai", visibility: "household", parent_recipe_id: p.based_on_recipe_id ?? null },
        p_ingredients: p.ingredients.map((i) => ({
          ...i,
          // Model-provided nutrition is always stored as an estimate.
          nutrition_source: [i.calories, i.protein_g, i.carbs_g, i.fat_g].some((v) => v != null) ? "estimated" : null,
        })),
        p_instructions: p.steps,
      });
      if (e) throw e;
      result = { message: `Saved “${p.recipe.title}” to your recipes.`, link: `/recipes/${rid}`, recipe_id: rid as string };
    } else {
      const p = payload as import("zod").infer<typeof ACTION_SCHEMAS.meal_plan>;
      const rows = [];
      for (const e of p.entries) {
        let recipeId = e.recipe_id ?? null;
        if (!recipeId && e.recipe_action_id) {
          const applied = await applyAction(db, userId, householdId, e.recipe_action_id).catch(() => null);
          recipeId = applied?.recipe_id ?? null;
        }
        rows.push({ household_id: householdId, plan_date: e.date, slot: e.slot, title: e.title, recipe_id: recipeId, servings: e.servings, assigned_to: e.for_member_ids, notes: e.notes ?? null });
      }
      const { error: e } = await db.from("meal_plan_entries").insert(rows);
      if (e) throw e;
      result = { message: `Added ${rows.length} meal${rows.length === 1 ? "" : "s"} to your plan.`, link: `/plan?week=${rows[0].plan_date}` };
    }
  } catch (e) {
    const message = e instanceof Error ? e.message : (e as { message?: string }).message ?? "Could not apply.";
    await db.from("ai_pending_actions").update({ status: "failed", result: { message }, resolved_at: new Date().toISOString() }).eq("id", actionId);
    throw new Error(message);
  }

  await db.from("ai_pending_actions").update({ status: "applied", result, resolved_at: new Date().toISOString() }).eq("id", actionId);
  return result;
}
