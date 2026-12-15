"use client";

import { supabase } from "@/lib/supabase/client";
import type { Recipe, RecipeIngredient } from "@/lib/types";
import { must } from "./use-live";

export async function loadRecipes(householdId: string): Promise<(Recipe & { favorite: boolean })[]> {
  const sb = supabase();
  const [recipes, favs] = await Promise.all([
    sb.from("recipes").select("*").eq("household_id", householdId).order("updated_at", { ascending: false }),
    sb.from("recipe_favorites").select("recipe_id"),
  ]);
  const fav = new Set((favs.data ?? []).map((f) => f.recipe_id as string));
  return (must(recipes) as Recipe[]).map((r) => ({ ...r, servings: Number(r.servings), favorite: fav.has(r.id) }));
}

export interface FullRecipe {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
  steps: string[];
  favorite: boolean;
  myRating: number | null;
}

export async function loadRecipe(id: string, userId: string): Promise<FullRecipe | null> {
  const sb = supabase();
  const { data: recipe, error } = await sb.from("recipes").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!recipe) return null;
  const [ings, steps, fav, rating] = await Promise.all([
    sb.from("recipe_ingredients").select("*").eq("recipe_id", id).order("position"),
    sb.from("recipe_instructions").select("body").eq("recipe_id", id).order("position"),
    sb.from("recipe_favorites").select("recipe_id").eq("recipe_id", id).maybeSingle(),
    sb.from("recipe_ratings").select("rating").eq("recipe_id", id).eq("user_id", userId).maybeSingle(),
  ]);
  const num = (v: unknown) => (v == null ? null : Number(v));
  return {
    recipe: { ...(recipe as Recipe), servings: Number(recipe.servings) },
    ingredients: (must(ings) as RecipeIngredient[]).map((i) => ({
      ...i, quantity: num(i.quantity), estimated_cost: num(i.estimated_cost), calories: num(i.calories),
      protein_g: num(i.protein_g), carbs_g: num(i.carbs_g), fat_g: num(i.fat_g), fiber_g: num(i.fiber_g),
    })),
    steps: (must(steps) as { body: string }[]).map((s) => s.body),
    favorite: Boolean(fav.data),
    myRating: rating.data ? Number(rating.data.rating) : null,
  };
}

export interface RecipeDraft {
  id?: string;
  household_id: string;
  title: string;
  description?: string | null;
  servings: number;
  prep_minutes?: number | null;
  cook_minutes?: number | null;
  difficulty?: string | null;
  visibility?: "private" | "household";
  meal_types?: string[];
  appliances?: string[];
  dietary_tags?: string[];
  allergens?: string[];
  storage_instructions?: string | null;
  reheating_instructions?: string | null;
  substitutions?: string | null;
  personal_notes?: string | null;
  image_url?: string | null;
  image_is_illustrative?: boolean;
  source?: "user" | "ai" | "imported";
  source_url?: string | null;
  parent_recipe_id?: string | null;
}

export async function saveRecipe(draft: RecipeDraft, ingredients: RecipeIngredient[], steps: string[]): Promise<string> {
  const { data, error } = await supabase().rpc("save_recipe", { p_recipe: draft, p_ingredients: ingredients, p_instructions: steps });
  if (error) throw new Error(error.message);
  return data as string;
}

export function ingredientNutrition(i: RecipeIngredient) {
  if (i.calories == null && i.protein_g == null && i.carbs_g == null && i.fat_g == null) return null;
  return { calories: i.calories ?? 0, protein: i.protein_g ?? 0, carbs: i.carbs_g ?? 0, fat: i.fat_g ?? 0, fiber: i.fiber_g ?? 0 };
}
