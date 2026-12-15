/**
 * Unit conversion for recipe scaling, unit pricing and shopping quantities.
 * Conversions only happen within one dimension (mass, volume, count); there is
 * no density table, so grams are never silently converted to cups.
 */

export type Dimension = "mass" | "volume" | "count";

interface UnitDef {
  dimension: Dimension;
  /** Factor to the dimension's base unit: grams, milliliters, or each. */
  toBase: number;
  label: string;
}

export const UNITS: Record<string, UnitDef> = {
  g: { dimension: "mass", toBase: 1, label: "g" },
  kg: { dimension: "mass", toBase: 1000, label: "kg" },
  oz: { dimension: "mass", toBase: 28.349523125, label: "oz" },
  lb: { dimension: "mass", toBase: 453.59237, label: "lb" },
  ml: { dimension: "volume", toBase: 1, label: "ml" },
  l: { dimension: "volume", toBase: 1000, label: "L" },
  tsp: { dimension: "volume", toBase: 4.92892159375, label: "tsp" },
  tbsp: { dimension: "volume", toBase: 14.78676478125, label: "tbsp" },
  cup: { dimension: "volume", toBase: 236.5882365, label: "cup" },
  fl_oz: { dimension: "volume", toBase: 29.5735295625, label: "fl oz" },
  pint: { dimension: "volume", toBase: 473.176473, label: "pint" },
  quart: { dimension: "volume", toBase: 946.352946, label: "quart" },
  gallon: { dimension: "volume", toBase: 3785.411784, label: "gallon" },
  each: { dimension: "count", toBase: 1, label: "each" },
  dozen: { dimension: "count", toBase: 12, label: "dozen" },
};

/** Countable package-style units that behave like "each" but keep their own name. */
const COUNT_ALIASES = ["piece", "slice", "can", "bottle", "bag", "box", "jar", "pack", "clove", "scoop", "serving"];

const ALIASES: Record<string, string> = {
  gram: "g", grams: "g", kilogram: "kg", kilograms: "kg",
  ounce: "oz", ounces: "oz", pound: "lb", pounds: "lb", lbs: "lb",
  milliliter: "ml", milliliters: "ml", liter: "l", liters: "l", litre: "l",
  teaspoon: "tsp", teaspoons: "tsp", tablespoon: "tbsp", tablespoons: "tbsp", tbs: "tbsp",
  cups: "cup", c: "cup", "fl oz": "fl_oz", floz: "fl_oz", pints: "pint", quarts: "quart", qt: "quart",
  gallons: "gallon", gal: "gallon", ea: "each", count: "each", ct: "each",
};

export function normalizeUnit(unit: string | null | undefined): string {
  if (!unit) return "each";
  const u = unit.trim().toLowerCase().replace(/\.$/, "");
  if (UNITS[u]) return u;
  if (ALIASES[u]) return ALIASES[u];
  const singular = u.endsWith("s") ? u.slice(0, -1) : u;
  if (UNITS[singular]) return singular;
  if (COUNT_ALIASES.includes(singular)) return singular;
  return u;
}

export function unitDimension(unit: string): Dimension | null {
  const u = normalizeUnit(unit);
  if (UNITS[u]) return UNITS[u].dimension;
  if (COUNT_ALIASES.includes(u)) return "count";
  return null;
}

/**
 * Convert a quantity between units of the same dimension.
 * Returns null when the conversion is not possible (different dimensions,
 * unknown units, or two different named count units like "can" → "jar").
 */
export function convert(quantity: number, from: string, to: string): number | null {
  const f = normalizeUnit(from);
  const t = normalizeUnit(to);
  if (f === t) return quantity;
  const fd = UNITS[f];
  const td = UNITS[t];
  if (!fd || !td || fd.dimension !== td.dimension) return null;
  return (quantity * fd.toBase) / td.toBase;
}

/** Round a quantity to a sensible number of decimals for display and storage. */
export function roundQuantity(q: number): number {
  if (q === 0) return 0;
  const abs = Math.abs(q);
  const decimals = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  const f = 10 ** decimals;
  return Math.round(q * f) / f;
}

/** Display a quantity using common kitchen fractions where they are close. */
export function formatQuantity(q: number): string {
  const whole = Math.floor(q);
  const frac = q - whole;
  const fractions: [number, string][] = [
    [0, ""], [0.125, "⅛"], [0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"], [1, ""],
  ];
  for (const [value, glyph] of fractions) {
    if (Math.abs(frac - value) < 0.02) {
      const w = value === 1 ? whole + 1 : whole;
      if (!glyph) return String(w);
      return w === 0 ? glyph : `${w} ${glyph}`;
    }
  }
  return String(roundQuantity(q));
}
