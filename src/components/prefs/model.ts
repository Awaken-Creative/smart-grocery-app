"use client";

import { supabase } from "@/lib/supabase/client";

export interface PrefsModel {
  display_name: string;
  zip_code: string;
  household_size: string;
  shopping_frequency: string;
  diet_tags: string[];
  goal_tags: string[];
  breakfast_routine: string;
  lunch_routine: string;
  dinner_routine: string;
  preferred_snacks: string;
  meal_prep_habits: string;
  cooking_experience: string;
  prep_time_minutes: string;
  preferred_meal_size: string;
  convenience_vs_cost: number;
  allergies: string[];
  intolerances: string[];
  dislikes: string[];
  favorites: string[];
  home_equipment: string[];
  work_equipment: string[];
  calories: string;
  protein_g: string;
  carbs_g: string;
  fat_g: string;
  fiber_g: string;
  objective: string;
  share_goals: boolean;
}

export const emptyPrefs: PrefsModel = {
  display_name: "", zip_code: "", household_size: "", shopping_frequency: "", diet_tags: [], goal_tags: [],
  breakfast_routine: "", lunch_routine: "", dinner_routine: "", preferred_snacks: "", meal_prep_habits: "",
  cooking_experience: "", prep_time_minutes: "", preferred_meal_size: "", convenience_vs_cost: 3,
  allergies: [], intolerances: [], dislikes: [], favorites: [], home_equipment: [], work_equipment: [],
  calories: "", protein_g: "", carbs_g: "", fat_g: "", fiber_g: "", objective: "", share_goals: false,
};

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const n = (v: string) => (v.trim() === "" ? null : Number(v));

export async function loadPrefs(userId: string): Promise<PrefsModel> {
  const sb = supabase();
  const [profile, prefs, restrictions, goals, equipment] = await Promise.all([
    sb.from("profiles").select("display_name").eq("id", userId).single(),
    sb.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
    sb.from("food_restrictions").select("kind, label").eq("user_id", userId),
    sb.from("nutrition_goals").select("*").eq("user_id", userId).maybeSingle(),
    sb.from("cooking_equipment").select("location, name").eq("user_id", userId),
  ]);
  const p = prefs.data ?? {};
  const g = goals.data ?? {};
  const r = restrictions.data ?? [];
  const e = equipment.data ?? [];
  const of = (kind: string) => r.filter((x) => x.kind === kind).map((x) => x.label as string);
  return {
    display_name: s(profile.data?.display_name),
    zip_code: s(p.zip_code), household_size: s(p.household_size), shopping_frequency: s(p.shopping_frequency),
    diet_tags: p.diet_tags ?? [], goal_tags: p.goal_tags ?? [],
    breakfast_routine: s(p.breakfast_routine), lunch_routine: s(p.lunch_routine), dinner_routine: s(p.dinner_routine),
    preferred_snacks: s(p.preferred_snacks), meal_prep_habits: s(p.meal_prep_habits), cooking_experience: s(p.cooking_experience),
    prep_time_minutes: s(p.prep_time_minutes), preferred_meal_size: s(p.preferred_meal_size), convenience_vs_cost: p.convenience_vs_cost ?? 3,
    allergies: of("allergy"), intolerances: of("intolerance"), dislikes: of("dislike"), favorites: of("favorite"),
    home_equipment: e.filter((x) => x.location === "home").map((x) => x.name as string),
    work_equipment: e.filter((x) => x.location === "work").map((x) => x.name as string),
    calories: s(g.calories), protein_g: s(g.protein_g), carbs_g: s(g.carbs_g), fat_g: s(g.fat_g), fiber_g: s(g.fiber_g),
    objective: s(g.objective), share_goals: Boolean(g.share_with_household),
  };
}

export async function savePrefs(userId: string, m: PrefsModel): Promise<void> {
  const sb = supabase();
  const check = (r: { error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); };
  check(await sb.from("profiles").update({ display_name: m.display_name.trim() }).eq("id", userId));
  check(await sb.from("user_preferences").upsert({
    user_id: userId,
    zip_code: m.zip_code.trim() || null,
    household_size: n(m.household_size),
    shopping_frequency: m.shopping_frequency || null,
    diet_tags: m.diet_tags, goal_tags: m.goal_tags,
    breakfast_routine: m.breakfast_routine || null, lunch_routine: m.lunch_routine || null, dinner_routine: m.dinner_routine || null,
    preferred_snacks: m.preferred_snacks || null, meal_prep_habits: m.meal_prep_habits || null,
    cooking_experience: m.cooking_experience || null, prep_time_minutes: n(m.prep_time_minutes),
    preferred_meal_size: m.preferred_meal_size || null, convenience_vs_cost: m.convenience_vs_cost,
  }));
  check(await sb.from("nutrition_goals").upsert({
    user_id: userId, calories: n(m.calories), protein_g: n(m.protein_g), carbs_g: n(m.carbs_g), fat_g: n(m.fat_g), fiber_g: n(m.fiber_g),
    objective: m.objective || null, share_with_household: m.share_goals,
  }));
  // Replace restriction and equipment lists with what the form shows.
  check(await sb.from("food_restrictions").delete().eq("user_id", userId));
  const restrictions = [
    ...m.allergies.map((label) => ({ kind: "allergy", label })),
    ...m.intolerances.map((label) => ({ kind: "intolerance", label })),
    ...m.dislikes.map((label) => ({ kind: "dislike", label })),
    ...m.favorites.map((label) => ({ kind: "favorite", label })),
  ].map((r) => ({ ...r, user_id: userId }));
  if (restrictions.length) check(await sb.from("food_restrictions").insert(restrictions));
  check(await sb.from("cooking_equipment").delete().eq("user_id", userId));
  const equipment = [
    ...m.home_equipment.map((name) => ({ location: "home", name })),
    ...m.work_equipment.map((name) => ({ location: "work", name })),
  ].map((e) => ({ ...e, user_id: userId }));
  if (equipment.length) check(await sb.from("cooking_equipment").insert(equipment));
}
