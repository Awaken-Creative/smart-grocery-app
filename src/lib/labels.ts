import type { PriceSource } from "./types";

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  verified_retailer: "Verified",
  receipt: "Receipt",
  user_entered: "Entered",
  historical: "Past price",
  estimated: "Estimate",
};

export const PRICE_SOURCE_HELP: Record<PriceSource, string> = {
  verified_retailer: "From the retailer's official data",
  receipt: "From a scanned receipt",
  user_entered: "Entered by your household",
  historical: "What your household paid last time",
  estimated: "An estimate, not a store price",
};

export const SLOT_LABEL: Record<string, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  post_workout: "Post-workout",
};

export const LIST_KIND_LABEL: Record<string, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  store: "Store",
  household: "Household",
  personal: "Personal",
  recurring: "Recurring",
  recipe: "Recipe",
  custom: "Custom",
};

export const DIET_TAGS = [
  "High protein", "Lower calorie", "Lower carb", "Budget-friendly", "Weight management", "Muscle building",
  "Grab-and-go", "Minimal prep", "Family-friendly", "Quick microwave meals", "Whole foods", "Convenient frozen foods",
  "Vegetarian", "Vegan", "Gluten-free", "Dairy-free",
];

export const APPLIANCES = ["Microwave", "Oven", "Stovetop", "Air fryer", "Slow cooker", "Instant Pot", "Blender", "Toaster", "Grill", "Refrigerator", "Freezer"];

export const KNOWN_CHAINS = [
  "Walmart", "Costco", "WinCo Foods", "Safeway", "Albertsons", "Fred Meyer", "Target", "Trader Joe's", "Grocery Outlet", "Kroger",
];
