"use client";

import { budgetStatus, currentPeriod } from "@/lib/calc";
import { supabase } from "@/lib/supabase/client";
import type { Budget, Transaction } from "@/lib/types";
import { must } from "./use-live";

export interface BudgetSummary {
  budget: Budget;
  start: Date;
  end: Date;
  spent: number;
  remaining: number;
  ratio: number;
  over: boolean;
}

function parseDate(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
}

/** The household's main active budget and spending in its current period. */
export async function loadBudgetSummary(householdId: string, userId: string): Promise<BudgetSummary | null> {
  const sb = supabase();
  const budgets = must(await sb.from("budgets").select("*").eq("household_id", householdId).eq("active", true).is("store_id", null)
    .order("owner_id", { ascending: true, nullsFirst: true }).order("created_at")) as Budget[];
  const budget = budgets.find((b) => b.owner_id === null && b.period !== "trip") ?? budgets.find((b) => b.owner_id === userId && b.period !== "trip");
  if (!budget) return null;
  const { start, end } = currentPeriod(budget.period as "weekly" | "biweekly" | "monthly", parseDate(budget.anchor_date));
  let q = sb.from("transactions").select("amount, is_personal, user_id").eq("household_id", householdId)
    .gte("occurred_at", start.toISOString()).lt("occurred_at", end.toISOString());
  if (budget.owner_id) q = q.eq("user_id", budget.owner_id);
  else q = q.eq("is_personal", false);
  const txs = must(await q) as Pick<Transaction, "amount">[];
  const spent = Math.round(txs.reduce((s, t) => s + Number(t.amount), 0) * 100) / 100;
  const status = budgetStatus(Number(budget.amount), spent);
  return { budget: { ...budget, amount: Number(budget.amount) }, start, end, ...status };
}
