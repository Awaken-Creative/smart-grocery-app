import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { budgetStatus, currentPeriod } from "@/lib/calc";

/**
 * A compact, factual summary of the household for the assistant's system
 * prompt. Only what meal and grocery planning needs: names, food rules,
 * the requester's own routines and goals, equipment, budget and lists.
 * Other members' nutrition goals are included only if they chose to share them.
 */
export async function buildHouseholdContext(db: SupabaseClient, userId: string, householdId: string): Promise<string> {
  const [hh, members, restrictions, prefs, goals, equipment, budgets, lists] = await Promise.all([
    db.from("households").select("name, default_tax_rate, zip_code").eq("id", householdId).single(),
    db.from("household_members").select("user_id, role, profile:profiles(display_name)").eq("household_id", householdId),
    db.from("food_restrictions").select("user_id, kind, label"),
    db.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
    db.from("nutrition_goals").select("*"),
    db.from("cooking_equipment").select("user_id, location, name"),
    db.from("budgets").select("*").eq("household_id", householdId).eq("active", true),
    db.from("grocery_lists").select("id, name, kind, visibility, budget").eq("household_id", householdId).is("archived_at", null).order("updated_at", { ascending: false }).limit(10),
  ]);

  const memberIds = new Set((members.data ?? []).map((m) => m.user_id as string));
  const lines: string[] = [];
  lines.push(`Household: ${hh.data?.name ?? "Unknown"} (default sales tax ${hh.data?.default_tax_rate ?? 0}%).`);
  lines.push("Members (id: name, role):");
  for (const m of members.data ?? []) {
    const name = (m.profile as unknown as { display_name: string } | null)?.display_name || "Member";
    lines.push(`- ${m.user_id}: ${name}${m.user_id === userId ? " (the person you are talking to)" : ""}, ${m.role}`);
    const r = (restrictions.data ?? []).filter((x) => x.user_id === m.user_id);
    for (const kind of ["allergy", "intolerance", "diet", "dislike", "favorite"]) {
      const labels = r.filter((x) => x.kind === kind).map((x) => x.label);
      if (labels.length) lines.push(`    ${kind === "allergy" ? "ALLERGIES" : kind === "intolerance" ? "Intolerances" : kind === "dislike" ? "Dislikes" : kind === "favorite" ? "Favorites" : "Diet"}: ${labels.join(", ")}`);
    }
    const g = (goals.data ?? []).find((x) => x.user_id === m.user_id && memberIds.has(x.user_id));
    if (g && [g.calories, g.protein_g, g.carbs_g, g.fat_g].some((v) => v != null)) {
      lines.push(`    Daily targets they set: ${[g.calories && `${g.calories} kcal`, g.protein_g && `${g.protein_g} g protein`, g.carbs_g && `${g.carbs_g} g carbs`, g.fat_g && `${g.fat_g} g fat`].filter(Boolean).join(", ")}${g.objective ? `; goal: ${g.objective}` : ""}`);
    }
    const eq = (equipment.data ?? []).filter((x) => x.user_id === m.user_id);
    const home = eq.filter((x) => x.location === "home").map((x) => x.name);
    const work = eq.filter((x) => x.location === "work").map((x) => x.name);
    if (home.length) lines.push(`    Kitchen at home: ${home.join(", ")}`);
    if (work.length) lines.push(`    At work: ${work.join(", ")}`);
  }

  const p = prefs.data;
  if (p) {
    const bits = [
      p.diet_tags?.length && `Prefers: ${p.diet_tags.join(", ")}`,
      p.goal_tags?.length && `Goals: ${p.goal_tags.join(", ")}`,
      p.breakfast_routine && `Breakfast routine: ${p.breakfast_routine}`,
      p.lunch_routine && `Lunch routine: ${p.lunch_routine}`,
      p.dinner_routine && `Dinner routine: ${p.dinner_routine}`,
      p.preferred_snacks && `Snacks: ${p.preferred_snacks}`,
      p.meal_prep_habits && `Meal prep: ${p.meal_prep_habits}`,
      p.cooking_experience && `Cooking experience: ${p.cooking_experience}`,
      p.prep_time_minutes && `Prep time per meal: about ${p.prep_time_minutes} min`,
      p.convenience_vs_cost && `Convenience vs cost (1 = cheapest, 5 = most convenient): ${p.convenience_vs_cost}`,
      p.household_size && `Shops for ${p.household_size} people`,
    ].filter(Boolean);
    if (bits.length) lines.push("About the person you are talking to:", ...bits.map((b) => `- ${b}`));
  }

  const b = (budgets.data ?? []).find((x) => x.owner_id === null && x.period !== "trip");
  if (b) {
    const [y, mo, d] = String(b.anchor_date).split("-").map(Number);
    const w = currentPeriod(b.period, new Date(y, mo - 1, d));
    const { data: tx } = await db.from("transactions").select("amount").eq("household_id", householdId).eq("is_personal", false)
      .gte("occurred_at", w.start.toISOString()).lt("occurred_at", w.end.toISOString());
    const spent = (tx ?? []).reduce((s, t) => s + Number(t.amount), 0);
    const st = budgetStatus(Number(b.amount), spent);
    lines.push(`Budget: $${Number(b.amount).toFixed(2)} per ${b.period === "biweekly" ? "two weeks" : b.period.replace("ly", "")}; spent $${st.spent.toFixed(2)} so far this period; $${st.remaining.toFixed(2)} left.`);
  } else {
    lines.push("Budget: none set.");
  }

  if ((lists.data ?? []).length) {
    lines.push("Open grocery lists (id: name):");
    for (const l of lists.data ?? []) lines.push(`- ${l.id}: ${l.name}${l.visibility === "private" ? " (private)" : ""}${l.budget != null ? `, trip budget $${l.budget}` : ""}`);
  } else {
    lines.push("Open grocery lists: none.");
  }
  return lines.join("\n");
}
