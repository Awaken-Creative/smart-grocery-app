// Row types for the tables the app reads. They mirror supabase/migrations.

export type HouseholdRole = "owner" | "admin" | "member";
export type Visibility = "private" | "household";
export type PriceSource = "verified_retailer" | "receipt" | "user_entered" | "historical" | "estimated";
export type ItemStatus = "open" | "purchased" | "skipped";
export type ListKind = "weekly" | "monthly" | "store" | "household" | "personal" | "recurring" | "recipe" | "custom";
export type BudgetPeriod = "trip" | "weekly" | "biweekly" | "monthly";
export type MealSlot = "breakfast" | "lunch" | "dinner" | "snack" | "post_workout";

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  active_household_id: string | null;
  onboarded_at: string | null;
}

export interface Household {
  id: string;
  name: string;
  image_url: string | null;
  default_tax_rate: number;
  currency: string;
  zip_code: string | null;
  is_sample: boolean;
}

export interface Member {
  household_id: string;
  user_id: string;
  role: HouseholdRole;
  share_nutrition_goals: boolean;
  joined_at: string;
  profile?: Pick<Profile, "id" | "display_name" | "avatar_url">;
}

export interface Store {
  id: string;
  household_id: string | null;
  name: string;
  chain: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  lat: number | null;
  lng: number | null;
  provider: string | null;
  provider_id: string | null;
  is_sample: boolean;
}

export interface FavoriteStore {
  id: string;
  household_id: string;
  store_id: string;
  label: string | null;
  location_kind: "home" | "work" | "other" | null;
  is_primary: boolean;
  store?: Store;
}

export interface Category {
  id: string;
  household_id: string;
  name: string;
  sort_order: number;
  is_default: boolean;
}

export interface GroceryList {
  id: string;
  household_id: string;
  owner_id: string;
  name: string;
  kind: ListKind;
  visibility: Visibility;
  store_id: string | null;
  budget: number | null;
  tax_rate: number | null;
  recurrence: string | null;
  archived_at: string | null;
  is_sample: boolean;
  created_at: string;
  updated_at: string;
}

export interface ListItem {
  id: string;
  list_id: string;
  household_id: string;
  product_id: string | null;
  name: string;
  brand: string | null;
  image_url: string | null;
  quantity: number;
  unit: string | null;
  estimated_price: number | null;
  estimated_price_source: PriceSource | null;
  actual_price: number | null;
  discount: number;
  coupon_note: string | null;
  taxable: boolean;
  store_id: string | null;
  category_id: string | null;
  status: ItemStatus;
  optional: boolean;
  notes: string | null;
  substitution: string | null;
  recipe_id: string | null;
  sort_order: number;
  added_by: string | null;
  purchased_by: string | null;
  purchased_at: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Budget {
  id: string;
  household_id: string;
  owner_id: string | null;
  name: string;
  period: BudgetPeriod;
  amount: number;
  anchor_date: string;
  store_id: string | null;
  active: boolean;
}

export interface Transaction {
  id: string;
  household_id: string;
  user_id: string;
  is_personal: boolean;
  amount: number;
  store_id: string | null;
  occurred_at: string;
  source: "shopping_session" | "receipt" | "manual";
  note: string | null;
}

export interface Activity {
  id: string;
  household_id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface Recipe {
  id: string;
  household_id: string;
  owner_id: string;
  visibility: Visibility;
  title: string;
  description: string | null;
  image_url: string | null;
  image_is_illustrative: boolean;
  servings: number;
  prep_minutes: number | null;
  cook_minutes: number | null;
  difficulty: "easy" | "medium" | "hard" | null;
  meal_types: string[];
  appliances: string[];
  dietary_tags: string[];
  allergens: string[];
  storage_instructions: string | null;
  reheating_instructions: string | null;
  substitutions: string | null;
  personal_notes: string | null;
  source: "user" | "ai" | "imported" | "sample";
  source_url: string | null;
  parent_recipe_id: string | null;
  is_sample: boolean;
  updated_at: string;
}

export type NutritionSource = "label" | "usda" | "open_food_facts" | "manual" | "estimated";

export interface RecipeIngredient {
  id?: string;
  recipe_id?: string;
  position?: number;
  name: string;
  quantity: number | null;
  unit: string | null;
  product_id?: string | null;
  estimated_cost: number | null;
  optional?: boolean;
  notes?: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  fiber_g: number | null;
  nutrition_source: NutritionSource | null;
}

export interface MealPlanEntry {
  id: string;
  household_id: string;
  plan_date: string;
  slot: MealSlot;
  recipe_id: string | null;
  title: string;
  servings: number;
  assigned_to: string[];
  notes: string | null;
  status: "planned" | "consumed" | "skipped";
  created_by: string | null;
  recipe?: Pick<Recipe, "id" | "title" | "image_url" | "prep_minutes" | "cook_minutes" | "servings"> | null;
}

export interface PendingAction {
  id: string;
  conversation_id: string;
  kind: string;
  summary: string;
  payload: Record<string, unknown>;
  status: "pending" | "applied" | "dismissed" | "failed";
  result: Record<string, unknown> | null;
  created_at: string;
}
