import { z } from "zod";

const money = z.number().min(0).max(10000);
const qty = z.number().positive().max(100000);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const ItemInput = z.object({
  name: z.string().trim().min(1).max(160),
  quantity: qty.default(1),
  unit: z.string().max(20).nullish(),
  estimated_price: money.nullish(),
  category: z.string().max(60).nullish(),
  notes: z.string().max(500).nullish(),
  optional: z.boolean().nullish(),
});

export const AddItemsPayload = z.object({
  list_id: z.string().uuid().nullish(),
  new_list_name: z.string().trim().min(1).max(80).nullish(),
  items: z.array(ItemInput).min(1).max(100),
}).refine((p) => p.list_id || p.new_list_name, { message: "Give list_id or new_list_name" });

export const UpdateItemsPayload = z.object({
  list_id: z.string().uuid(),
  updates: z.array(z.object({
    item_id: z.string().uuid(),
    quantity: qty.nullish(),
    notes: z.string().max(500).nullish(),
    estimated_price: money.nullish(),
  })).min(1).max(100),
});

export const IngredientInput = z.object({
  name: z.string().trim().min(1).max(160),
  quantity: z.number().positive().nullish(),
  unit: z.string().max(20).nullish(),
  estimated_cost: money.nullish(),
  calories: z.number().min(0).max(20000).nullish(),
  protein_g: z.number().min(0).max(2000).nullish(),
  carbs_g: z.number().min(0).max(2000).nullish(),
  fat_g: z.number().min(0).max(2000).nullish(),
  fiber_g: z.number().min(0).max(500).nullish(),
  notes: z.string().max(300).nullish(),
});

export const SaveRecipePayload = z.object({
  recipe: z.object({
    title: z.string().trim().min(1).max(140),
    description: z.string().max(2000).nullish(),
    servings: z.number().positive().max(100),
    prep_minutes: z.number().int().min(0).max(1440).nullish(),
    cook_minutes: z.number().int().min(0).max(1440).nullish(),
    difficulty: z.enum(["easy", "medium", "hard"]).nullish(),
    meal_types: z.array(z.string().max(30)).max(10).default([]),
    appliances: z.array(z.string().max(40)).max(15).default([]),
    dietary_tags: z.array(z.string().max(40)).max(15).default([]),
    allergens: z.array(z.string().max(40)).max(15).default([]),
    storage_instructions: z.string().max(2000).nullish(),
    reheating_instructions: z.string().max(2000).nullish(),
    substitutions: z.string().max(2000).nullish(),
  }),
  ingredients: z.array(IngredientInput).min(1).max(60),
  steps: z.array(z.string().trim().min(1).max(2000)).min(1).max(40),
  based_on_recipe_id: z.string().uuid().nullish(),
});

export const MealPlanPayload = z.object({
  entries: z.array(z.object({
    date: isoDate,
    slot: z.enum(["breakfast", "lunch", "dinner", "snack", "post_workout"]),
    title: z.string().trim().min(1).max(140),
    recipe_id: z.string().uuid().nullish(),
    recipe_action_id: z.string().uuid().nullish(),
    servings: z.number().positive().max(100).default(1),
    for_member_ids: z.array(z.string().uuid()).max(20).default([]),
    notes: z.string().max(500).nullish(),
  })).min(1).max(60),
});

export const ACTION_SCHEMAS = {
  add_items: AddItemsPayload,
  update_items: UpdateItemsPayload,
  save_recipe: SaveRecipePayload,
  meal_plan: MealPlanPayload,
} as const;

export type ActionKind = keyof typeof ACTION_SCHEMAS;
