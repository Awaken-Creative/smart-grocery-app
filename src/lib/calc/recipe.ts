import { fromCents, toCents } from "./money";
import { roundQuantity } from "./units";

export interface IngredientInput {
  id?: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  /** Estimated cost of the quantity used in the recipe as written. */
  estimatedCost?: number | null;
  nutrition?: NutritionValues | null;
}

export interface NutritionValues {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
}

export function scaleFactor(fromServings: number, toServings: number): number {
  if (!(fromServings > 0) || !(toServings > 0)) throw new RangeError("Servings must be positive");
  return toServings / fromServings;
}

/** Scale every ingredient quantity (and its cost and nutrition) by servings. */
export function scaleIngredients<T extends IngredientInput>(ingredients: T[], fromServings: number, toServings: number): T[] {
  const factor = scaleFactor(fromServings, toServings);
  return ingredients.map((ing) => ({
    ...ing,
    quantity: ing.quantity === null ? null : roundQuantity(ing.quantity * factor),
    estimatedCost: ing.estimatedCost == null ? ing.estimatedCost : fromCents(Math.round(toCents(ing.estimatedCost) * factor)),
    nutrition: ing.nutrition ? scaleNutrition(ing.nutrition, factor) : ing.nutrition,
  }));
}

export function scaleNutrition(n: NutritionValues, factor: number): NutritionValues {
  const r = (v: number) => Math.round(v * factor * 10) / 10;
  return { calories: r(n.calories), protein: r(n.protein), carbs: r(n.carbs), fat: r(n.fat), fiber: n.fiber == null ? undefined : r(n.fiber) };
}

export interface RecipeTotals {
  totalCost: number | null;
  costPerServing: number | null;
  /** Ingredients without a cost, so the total is a lower bound. */
  missingCostCount: number;
  nutritionPerServing: NutritionValues | null;
  missingNutritionCount: number;
}

export function recipeTotals(ingredients: IngredientInput[], servings: number): RecipeTotals {
  let costCents = 0, missingCost = 0, missingNutrition = 0;
  const sum: NutritionValues = { calories: 0, protein: 0, carbs: 0, fat: 0, fiber: 0 };
  for (const ing of ingredients) {
    if (ing.estimatedCost == null) missingCost += 1;
    else costCents += toCents(ing.estimatedCost);
    if (!ing.nutrition) missingNutrition += 1;
    else {
      sum.calories += ing.nutrition.calories;
      sum.protein += ing.nutrition.protein;
      sum.carbs += ing.nutrition.carbs;
      sum.fat += ing.nutrition.fat;
      sum.fiber! += ing.nutrition.fiber ?? 0;
    }
  }
  const hasCost = ingredients.length > 0 && missingCost < ingredients.length;
  const hasNutrition = ingredients.length > 0 && missingNutrition < ingredients.length;
  return {
    totalCost: hasCost ? fromCents(costCents) : null,
    costPerServing: hasCost ? fromCents(Math.round(costCents / servings)) : null,
    missingCostCount: missingCost,
    nutritionPerServing: hasNutrition ? scaleNutrition(sum, 1 / servings) : null,
    missingNutritionCount: missingNutrition,
  };
}
