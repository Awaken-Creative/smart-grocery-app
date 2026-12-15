import { describe, expect, it } from "vitest";
import {
  computeCartTotals, savingsSuggestions, lineTotal,
  convert, normalizeUnit, formatQuantity,
  unitPrice, scaleIngredients, recipeTotals,
  currentPeriod, parseMoney, roundMoney,
  type CartItemInput,
} from "@/lib/calc";

const item = (o: Partial<CartItemInput> & { id: string }): CartItemInput => ({
  quantity: 1, estimatedPrice: null, actualPrice: null, discount: 0, taxable: false, status: "open", ...o,
});

describe("money", () => {
  it("parses user input", () => {
    expect(parseMoney("$3.49")).toBe(3.49);
    expect(parseMoney("3,5")).toBe(3.5);
    expect(parseMoney("abc")).toBeNull();
    expect(parseMoney("-1")).toBeNull();
  });
  it("avoids float drift", () => {
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
  });
});

describe("cart totals", () => {
  it("uses actual price over estimate and flags estimates", () => {
    const items = [
      item({ id: "a", quantity: 2, estimatedPrice: 3, actualPrice: 2.5, status: "purchased" }),
      item({ id: "b", quantity: 1, estimatedPrice: 4, status: "purchased" }),
      item({ id: "c", quantity: 3, estimatedPrice: 1.1, status: "open" }),
    ];
    const t = computeCartTotals(items, { taxRatePercent: 0, budget: 20 });
    expect(t.cartSubtotal).toBe(9);
    expect(t.projectedSubtotal).toBe(12.3);
    expect(t.cartHasEstimates).toBe(true);
    expect(t.lines.a.isEstimate).toBe(false);
    expect(t.remainingBudget).toBe(7.7);
    expect(t.remainingAfterCart).toBe(11);
    expect(t.progress).toBeCloseTo(2 / 3);
  });

  it("applies tax only to taxable lines, after discounts", () => {
    const items = [
      item({ id: "soda", quantity: 2, actualPrice: 5, discount: 1, taxable: true, status: "purchased" }),
      item({ id: "milk", quantity: 1, actualPrice: 4, taxable: false, status: "purchased" }),
    ];
    const t = computeCartTotals(items, { taxRatePercent: 8.9, budget: null });
    // taxable net = 9.00, tax = 0.801 -> 0.80
    expect(t.cartTax).toBe(0.8);
    expect(t.cartSubtotal).toBe(13);
    expect(t.cartTotal).toBe(13.8);
    expect(t.totalDiscounts).toBe(1);
    expect(t.remainingBudget).toBeNull();
  });

  it("excludes skipped items and counts unpriced lines", () => {
    const items = [
      item({ id: "a", estimatedPrice: 10, status: "skipped" }),
      item({ id: "b", status: "open" }),
      item({ id: "c", estimatedPrice: 2, status: "open" }),
    ];
    const t = computeCartTotals(items, { taxRatePercent: 0, budget: 1 });
    expect(t.projectedTotal).toBe(2);
    expect(t.unpricedCount).toBe(1);
    expect(t.counts.skipped).toBe(1);
    expect(t.overBudget).toBe(true);
  });

  it("never lets a discount make a line negative", () => {
    expect(lineTotal(item({ id: "x", actualPrice: 1, discount: 5 }), 0).amount).toBe(0);
  });

  it("suggests savings without removing anything", () => {
    const items = [
      { ...item({ id: "a", estimatedPrice: 30, optional: true }), name: "Steak" },
      { ...item({ id: "b", estimatedPrice: 5 }), name: "Bread" },
    ];
    const t = computeCartTotals(items, { taxRatePercent: 0, budget: 20 });
    const s = savingsSuggestions(items, t);
    expect(s[0]).toMatchObject({ id: "a", reason: "Marked optional" });
    expect(items).toHaveLength(2);
  });
});

describe("units", () => {
  it("normalizes aliases", () => {
    expect(normalizeUnit("Tablespoons")).toBe("tbsp");
    expect(normalizeUnit("lbs")).toBe("lb");
    expect(normalizeUnit("cans")).toBe("can");
  });
  it("converts within a dimension only", () => {
    expect(convert(1, "lb", "oz")).toBeCloseTo(16);
    expect(convert(3, "tsp", "tbsp")).toBeCloseTo(1);
    expect(convert(1, "cup", "g")).toBeNull();
  });
  it("formats fractions", () => {
    expect(formatQuantity(1.5)).toBe("1 ½");
    expect(formatQuantity(0.333)).toBe("⅓");
    expect(formatQuantity(2)).toBe("2");
  });
});

describe("unit price", () => {
  it("normalizes mass to per-oz", () => {
    expect(unitPrice(4.8, 1, "lb")!.value).toBeCloseTo(0.3);
    expect(unitPrice(3, 12, "each")!.label).toBe("$0.25/each");
    expect(unitPrice(3, 0, "oz")).toBeNull();
  });
});

describe("recipes", () => {
  const ingredients = [
    { name: "Chocolate whey", quantity: 1, unit: "scoop", estimatedCost: 1.2, nutrition: { calories: 120, protein: 24, carbs: 3, fat: 1.5 } },
    { name: "PB2", quantity: 2, unit: "tbsp", estimatedCost: 0.4, nutrition: { calories: 60, protein: 6, carbs: 5, fat: 1.5 } },
    { name: "Water", quantity: 2, unit: "tbsp", estimatedCost: null, nutrition: null },
  ];
  it("scales 1 serving to 5", () => {
    const scaled = scaleIngredients(ingredients, 1, 5);
    expect(scaled[0].quantity).toBe(5);
    expect(scaled[1].quantity).toBe(10);
    expect(scaled[0].estimatedCost).toBe(6);
    expect(scaled[0].nutrition!.protein).toBe(120);
  });
  it("per-serving totals stay constant after scaling", () => {
    const one = recipeTotals(ingredients, 1);
    const five = recipeTotals(scaleIngredients(ingredients, 1, 5), 5);
    expect(five.costPerServing).toBe(one.costPerServing);
    expect(five.nutritionPerServing!.protein).toBe(30);
    expect(five.missingCostCount).toBe(1);
  });
  it("rejects invalid servings", () => {
    expect(() => scaleIngredients(ingredients, 0, 2)).toThrow();
  });
});

describe("budget periods", () => {
  it("anchors biweekly windows", () => {
    const w = currentPeriod("biweekly", new Date(2026, 0, 2), new Date(2026, 0, 20));
    expect(w.start).toEqual(new Date(2026, 0, 16));
    expect(w.end).toEqual(new Date(2026, 0, 30));
  });
  it("handles monthly anchor on the 31st", () => {
    const w = currentPeriod("monthly", new Date(2026, 0, 31), new Date(2026, 1, 10));
    expect(w.start).toEqual(new Date(2026, 0, 31));
    expect(w.end).toEqual(new Date(2026, 1, 28));
  });
});
