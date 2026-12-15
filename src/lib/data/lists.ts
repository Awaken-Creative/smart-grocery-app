"use client";

import { supabase } from "@/lib/supabase/client";
import type { Category, GroceryList, ListItem } from "@/lib/types";
import { must } from "./use-live";

export async function loadLists(householdId: string, includeArchived = false): Promise<(GroceryList & { open_count: number; total_count: number })[]> {
  const sb = supabase();
  let q = sb.from("grocery_lists").select("*, items:grocery_list_items(status)").eq("household_id", householdId).order("updated_at", { ascending: false });
  if (!includeArchived) q = q.is("archived_at", null);
  const rows = must(await q) as (GroceryList & { items: { status: string }[] })[];
  return rows.map(({ items, ...l }) => ({ ...l, open_count: items.filter((i) => i.status === "open").length, total_count: items.length }));
}

export async function loadCategories(householdId: string): Promise<Category[]> {
  return must(await supabase().from("grocery_categories").select("*").eq("household_id", householdId).order("sort_order")) as Category[];
}

/** Guess a category from the item name. Returns the "Other" category when unsure. */
export function guessCategory(name: string, categories: Category[]): string | null {
  const n = name.toLowerCase();
  const rules: [RegExp, string][] = [
    [/\b(apple|banana|berr|lettuce|spinach|kale|tomato|onion|garlic|potato|carrot|pepper|avocado|lemon|lime|orange|grape|cucumber|broccoli|produce|herb|cilantro|celery|mushroom|fruit|salad|arugula|squash|zucchini)/, "Produce"],
    [/\b(chicken|beef|pork|turkey|salmon|tuna|fish|shrimp|steak|sausage|bacon|tofu|ground|ham|egg)/, "Meat and protein"],
    [/\b(milk|cheese|yogurt|butter|cream|cottage|kefir|creamer)/, "Dairy and refrigerated"],
    [/\b(cereal|oat|granola|pancake|waffle|bagel|rice cake|english muffin)/, "Breakfast"],
    [/\b(frozen|ice cream|pizza)/, "Frozen foods"],
    [/\b(soda|coke|dr pepper|pepsi|water|juice|coffee|tea|sparkling|beer|wine|drink)/, "Beverages"],
    [/\b(chip|cracker|cookie|bar\b|bars\b|popcorn|pretzel|nuts|candy|chocolate|jerky)/, "Snacks"],
    [/\b(sauce|ketchup|mustard|mayo|dressing|salsa|syrup|vinegar|oil|seasoning|spice|salt)/, "Sauces and condiments"],
    [/\b(paper|towel|detergent|soap|trash|foil|wrap|sponge|cleaner|dish)/, "Household supplies"],
    [/\b(shampoo|toothpaste|deodorant|lotion|razor|floss)/, "Personal care"],
    [/\b(rice|pasta|bean|flour|sugar|bread|peanut butter|pb2|can|soup|broth|cereal|protein powder|whey)/, "Pantry"],
  ];
  for (const [re, cat] of rules) {
    if (re.test(n)) return categories.find((c) => c.name === cat)?.id ?? null;
  }
  return categories.find((c) => c.name === "Other")?.id ?? null;
}

/** Most recent price the household recorded for an item with this name. */
export async function lastKnownPrice(householdId: string, name: string): Promise<number | null> {
  const { data } = await supabase().from("product_prices").select("price").eq("household_id", householdId)
    .ilike("item_name", name.trim()).order("observed_at", { ascending: false }).limit(1);
  return data?.[0] ? Number(data[0].price) : null;
}

/**
 * Add an item to a list. If the household has paid for this item before, the
 * last price is pre-filled and labeled as historical, never as a store price.
 */
export async function addItem(list: Pick<GroceryList, "id" | "household_id">, categories: Category[], input: Partial<ListItem> & { name: string }): Promise<ListItem> {
  const name = input.name.trim();
  let estimated = input.estimated_price ?? null;
  let source = input.estimated_price_source ?? (estimated != null ? "user_entered" : null);
  if (estimated == null) {
    const past = await lastKnownPrice(list.household_id, name);
    if (past != null) { estimated = past; source = "historical"; }
  }
  const row = {
    id: crypto.randomUUID(),
    list_id: list.id,
    household_id: list.household_id,
    name,
    quantity: input.quantity ?? 1,
    unit: input.unit ?? null,
    estimated_price: estimated,
    estimated_price_source: source,
    category_id: input.category_id ?? guessCategory(name, categories),
    notes: input.notes ?? null,
    optional: input.optional ?? false,
    taxable: input.taxable ?? false,
    recipe_id: input.recipe_id ?? null,
    brand: input.brand ?? null,
    store_id: input.store_id ?? null,
  };
  return must(await supabase().from("grocery_list_items").insert(row).select().single()) as ListItem;
}

/** Find the list quick-add should use: the newest weekly or household list, or a new one. */
export async function defaultListFor(householdId: string, userId: string): Promise<GroceryList> {
  const sb = supabase();
  const { data } = await sb.from("grocery_lists").select("*").eq("household_id", householdId).is("archived_at", null)
    .eq("visibility", "household").order("updated_at", { ascending: false }).limit(5);
  const lists = (data ?? []) as GroceryList[];
  const pick = lists.find((l) => l.kind === "weekly" || l.kind === "household") ?? lists[0];
  if (pick) return pick;
  return must(await sb.from("grocery_lists").insert({ household_id: householdId, owner_id: userId, name: "Groceries", kind: "weekly" }).select().single()) as GroceryList;
}
