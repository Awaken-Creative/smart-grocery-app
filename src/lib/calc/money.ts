/**
 * Money helpers. All arithmetic is done in integer cents so totals never
 * drift from floating-point error (0.1 + 0.2 problems).
 */

export function toCents(amount: number): number {
  if (!Number.isFinite(amount)) throw new RangeError(`Invalid amount: ${amount}`);
  return Math.round(amount * 100);
}

export function fromCents(cents: number): number {
  return Math.round(cents) / 100;
}

/** Round a dollar amount to cents, half away from zero. */
export function roundMoney(amount: number): number {
  return fromCents(toCents(amount));
}

export function formatMoney(amount: number | null | undefined, currency = "USD"): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

/** Parse a user-typed price like "$3.49" or "3,49" into a number, or null. */
export function parseMoney(input: string): number | null {
  const cleaned = input.replace(/[$\s]/g, "").replace(",", ".");
  if (cleaned === "") return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return roundMoney(value);
}
