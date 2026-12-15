"use client";

import { supabase } from "@/lib/supabase/client";
import type { MealPlanEntry } from "@/lib/types";
import { must } from "./use-live";

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/** Monday of the week containing d. */
export function startOfWeek(d: Date): Date {
  const day = (d.getDay() + 6) % 7;
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -day);
}

export async function loadMeals(householdId: string, from: Date, toExclusive: Date): Promise<MealPlanEntry[]> {
  return must(await supabase().from("meal_plan_entries")
    .select("*, recipe:recipes(id, title, image_url, prep_minutes, cook_minutes, servings)")
    .eq("household_id", householdId).gte("plan_date", isoDate(from)).lt("plan_date", isoDate(toExclusive))
    .order("plan_date")) as MealPlanEntry[];
}

export const SLOT_ORDER = ["breakfast", "lunch", "dinner", "snack", "post_workout"] as const;
