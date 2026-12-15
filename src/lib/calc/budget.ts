export type BudgetPeriod = "trip" | "weekly" | "biweekly" | "monthly";

export interface PeriodWindow {
  start: Date;
  /** Exclusive end. */
  end: Date;
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * The budget window containing `now`. Weekly and biweekly windows are anchored
 * to `anchor` (the budget's start date) so a biweekly budget lines up with paydays.
 */
export function currentPeriod(period: Exclude<BudgetPeriod, "trip">, anchor: Date, now: Date = new Date()): PeriodWindow {
  if (period === "monthly") {
    const day = anchor.getDate();
    let start = new Date(now.getFullYear(), now.getMonth(), Math.min(day, daysInMonth(now.getFullYear(), now.getMonth())));
    if (start > now) {
      const y = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
      const m = (now.getMonth() + 11) % 12;
      start = new Date(y, m, Math.min(day, daysInMonth(y, m)));
    }
    const ny = start.getMonth() === 11 ? start.getFullYear() + 1 : start.getFullYear();
    const nm = (start.getMonth() + 1) % 12;
    return { start, end: new Date(ny, nm, Math.min(day, daysInMonth(ny, nm))) };
  }
  const lengthDays = period === "weekly" ? 7 : 14;
  const a = startOfDay(anchor);
  const n = startOfDay(now);
  const diffDays = Math.round((n.getTime() - a.getTime()) / 86_400_000);
  const k = Math.floor(diffDays / lengthDays);
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate() + k * lengthDays);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + lengthDays);
  return { start, end };
}

function daysInMonth(y: number, m: number): number {
  return new Date(y, m + 1, 0).getDate();
}

export function budgetStatus(amount: number, spent: number) {
  const remaining = Math.round((amount - spent) * 100) / 100;
  return { amount, spent, remaining, ratio: amount > 0 ? spent / amount : 0, over: remaining < 0 };
}
