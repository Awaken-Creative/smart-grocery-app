"use client";

import { CheckCircle2, Pencil, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { formatMoney } from "@/lib/calc";
import type { BudgetSummary } from "@/lib/data/budget";
import { cn } from "@/lib/cn";

const PERIOD = { weekly: "This week", biweekly: "These two weeks", monthly: "This month", trip: "This trip" } as const;

export function BudgetCard({ summary }: { summary: BudgetSummary | null }) {
  if (!summary) {
    return (
      <div className="rounded-3xl bg-gradient-to-br from-brand-soft to-surface p-5 ring-1 ring-line/70">
        <p className="font-semibold">Set a grocery budget</p>
        <p className="mt-1 text-sm text-muted">Track spending against a weekly, biweekly or monthly budget.</p>
        <Link href="/budget" className="mt-3 inline-flex h-9 items-center rounded-full bg-brand px-4 text-sm font-semibold text-brand-ink">Set budget</Link>
      </div>
    );
  }
  const pct = Math.min(100, Math.round(summary.ratio * 100));
  return (
    <div className={cn("relative overflow-hidden rounded-3xl p-5 ring-1 ring-line/70", summary.over ? "bg-gradient-to-br from-danger-soft to-surface" : "bg-gradient-to-br from-brand-soft via-brand-soft/60 to-surface")}>
      <div className="flex items-start justify-between">
        <div>
          <p className="font-semibold">{summary.budget.name}</p>
          <p className="text-xs text-muted">{PERIOD[summary.budget.period]}</p>
        </div>
        <Link href="/budget" className="rounded-full p-2 text-muted hover:bg-surface/60" aria-label="Edit budget"><Pencil className="h-4 w-4" /></Link>
      </div>
      <p className="mt-3 text-sm text-muted">Spent</p>
      <p className="tabular text-4xl font-bold tracking-tight">
        {formatMoney(summary.spent)} <span className="text-lg font-semibold text-muted">of {formatMoney(summary.budget.amount)}</span>
      </p>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface/70" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Budget used">
        <div className={cn("h-full rounded-full", summary.over ? "bg-danger" : "bg-brand")} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-2 flex items-center justify-between text-sm">
        <span className={cn("flex items-center gap-1.5 font-medium", summary.over ? "text-danger" : "text-brand")}>
          {summary.over ? <TriangleAlert className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
          {summary.over ? `${formatMoney(-summary.remaining)} over` : `${formatMoney(summary.remaining)} remaining`}
        </span>
        <span className="tabular text-muted">{pct}%</span>
      </div>
    </div>
  );
}
