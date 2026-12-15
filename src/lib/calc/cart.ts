import { fromCents, toCents } from "./money";

export type ItemStatus = "open" | "purchased" | "skipped";

export interface CartItemInput {
  id: string;
  quantity: number;
  /** Estimated price per unit (from history, a manual guess, or a retailer). */
  estimatedPrice: number | null;
  /** Price actually paid per unit, entered in the store or from a receipt. */
  actualPrice: number | null;
  /** Discount for the whole line, in dollars (coupon, sale). */
  discount?: number | null;
  taxable?: boolean;
  status: ItemStatus;
  optional?: boolean;
}

export interface CartSettings {
  /** Sales tax as a percentage, e.g. 8.9 for 8.9%. */
  taxRatePercent: number;
  budget: number | null;
}

export interface LineTotal {
  id: string;
  /** Line total after discount, never negative. Null if no price is known. */
  amount: number | null;
  /** True when the amount is based on the estimated price, not the actual price. */
  isEstimate: boolean;
  tax: number;
}

export interface CartTotals {
  /** Purchased items only. */
  cartSubtotal: number;
  cartTax: number;
  cartTotal: number;
  /** Purchased + still-open items (skipped items excluded). */
  projectedSubtotal: number;
  projectedTax: number;
  projectedTotal: number;
  totalDiscounts: number;
  /** Budget minus projected total; null when no budget is set. */
  remainingBudget: number | null;
  /** Budget minus what is already in the cart. */
  remainingAfterCart: number | null;
  overBudget: boolean;
  /** Any purchased line still uses an estimated price. */
  cartHasEstimates: boolean;
  /** Lines with no price at all, so the projection is incomplete. */
  unpricedCount: number;
  counts: { open: number; purchased: number; skipped: number; total: number };
  /** Share of non-skipped items that are purchased, 0..1. */
  progress: number;
  lines: Record<string, LineTotal>;
}

export function lineTotal(item: CartItemInput, taxRatePercent: number): LineTotal {
  const unit = item.actualPrice ?? item.estimatedPrice;
  if (unit === null || unit === undefined) {
    return { id: item.id, amount: null, isEstimate: true, tax: 0 };
  }
  const grossCents = Math.round(toCents(unit) * item.quantity);
  const discountCents = toCents(item.discount ?? 0);
  const netCents = Math.max(0, grossCents - discountCents);
  const taxCents = item.taxable ? Math.round((netCents * taxRatePercent) / 100) : 0;
  return {
    id: item.id,
    amount: fromCents(netCents),
    isEstimate: item.actualPrice === null || item.actualPrice === undefined,
    tax: fromCents(taxCents),
  };
}

/**
 * Deterministic totals for shopping mode. Tax is computed per line (items can
 * be tax-exempt, as most groceries are in many states) and rounded per line.
 */
export function computeCartTotals(items: CartItemInput[], settings: CartSettings): CartTotals {
  let cartCents = 0, cartTaxCents = 0, projCents = 0, projTaxCents = 0, discountCents = 0;
  let cartHasEstimates = false, unpricedCount = 0;
  const counts = { open: 0, purchased: 0, skipped: 0, total: items.length };
  const lines: Record<string, LineTotal> = {};

  for (const item of items) {
    counts[item.status] += 1;
    const line = lineTotal(item, settings.taxRatePercent);
    lines[item.id] = line;
    if (item.status === "skipped") continue;
    if (line.amount === null) {
      unpricedCount += 1;
      continue;
    }
    discountCents += Math.min(toCents(item.discount ?? 0), Math.round(toCents(item.actualPrice ?? item.estimatedPrice ?? 0) * item.quantity));
    projCents += toCents(line.amount);
    projTaxCents += toCents(line.tax);
    if (item.status === "purchased") {
      cartCents += toCents(line.amount);
      cartTaxCents += toCents(line.tax);
      if (line.isEstimate) cartHasEstimates = true;
    }
  }

  const projectedTotal = fromCents(projCents + projTaxCents);
  const cartTotal = fromCents(cartCents + cartTaxCents);
  const budget = settings.budget;
  const active = counts.open + counts.purchased;

  return {
    cartSubtotal: fromCents(cartCents),
    cartTax: fromCents(cartTaxCents),
    cartTotal,
    projectedSubtotal: fromCents(projCents),
    projectedTax: fromCents(projTaxCents),
    projectedTotal,
    totalDiscounts: fromCents(discountCents),
    remainingBudget: budget === null ? null : fromCents(toCents(budget) - toCents(projectedTotal)),
    remainingAfterCart: budget === null ? null : fromCents(toCents(budget) - toCents(cartTotal)),
    overBudget: budget !== null && toCents(projectedTotal) > toCents(budget),
    cartHasEstimates,
    unpricedCount,
    counts,
    progress: active === 0 ? 0 : counts.purchased / active,
    lines,
  };
}

/**
 * Non-destructive savings ideas when over budget: suggests optional items and
 * the priciest open lines to reconsider. Never removes anything itself.
 */
export function savingsSuggestions(
  items: (CartItemInput & { name: string })[],
  totals: CartTotals,
): { id: string; name: string; amount: number; reason: string }[] {
  if (!totals.overBudget) return [];
  const open = items.filter((i) => i.status === "open" && totals.lines[i.id]?.amount != null);
  const optional = open
    .filter((i) => i.optional)
    .map((i) => ({ id: i.id, name: i.name, amount: totals.lines[i.id].amount!, reason: "Marked optional" }));
  const priciest = open
    .filter((i) => !i.optional)
    .sort((a, b) => totals.lines[b.id].amount! - totals.lines[a.id].amount!)
    .slice(0, 3)
    .map((i) => ({ id: i.id, name: i.name, amount: totals.lines[i.id].amount!, reason: "One of the largest items left" }));
  return [...optional, ...priciest];
}
