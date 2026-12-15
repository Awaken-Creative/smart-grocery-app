"use client";

import { CalendarDays, Check, ChefHat, ListPlus, PencilLine, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { apiFetch } from "@/lib/supabase/client";
import { Badge, Button } from "@/components/ui";
import { formatMoney } from "@/lib/calc";

export interface PendingAction {
  id: string;
  kind: "add_items" | "update_items" | "save_recipe" | "meal_plan";
  summary: string;
  payload: Record<string, unknown>;
  status: "pending" | "applied" | "dismissed" | "failed";
  result: { message?: string; link?: string } | null;
  created_at?: string;
}

const META = {
  add_items: { icon: ListPlus, label: "Add to grocery list" },
  update_items: { icon: PencilLine, label: "Update list items" },
  save_recipe: { icon: ChefHat, label: "Save recipe" },
  meal_plan: { icon: CalendarDays, label: "Add to meal plan" },
} as const;

type Item = { name: string; quantity?: number; unit?: string | null; estimated_price?: number | null };
type Entry = { date: string; slot: string; title: string };
type Ing = { name: string; quantity?: number | null; unit?: string | null };

function dayLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function Preview({ action }: { action: PendingAction }) {
  const p = action.payload;
  if (action.kind === "add_items") {
    const items = (p.items as Item[]) ?? [];
    const est = items.reduce((s, i) => s + (i.estimated_price ?? 0) * 100, 0) / 100;
    return (
      <div className="text-sm">
        {p.new_list_name ? <p className="mb-1 text-muted">New list: <b className="text-ink">{String(p.new_list_name)}</b></p> : null}
        <ul className="grid gap-0.5">
          {items.slice(0, 12).map((i, k) => <li key={k}>• {i.name}{i.quantity ? ` × ${i.quantity}${i.unit ? ` ${i.unit}` : ""}` : ""}</li>)}
          {items.length > 12 && <li className="text-muted">and {items.length - 12} more</li>}
        </ul>
        {est > 0 && <p className="mt-1.5 text-muted">Estimated {formatMoney(est)} (an estimate, not store prices)</p>}
      </div>
    );
  }
  if (action.kind === "meal_plan") {
    const entries = (p.entries as Entry[]) ?? [];
    return (
      <ul className="grid gap-0.5 text-sm">
        {entries.slice(0, 14).map((e, k) => <li key={k}><span className="text-muted">{dayLabel(e.date)} · {e.slot.replace("_", " ")}:</span> {e.title}</li>)}
        {entries.length > 14 && <li className="text-muted">and {entries.length - 14} more</li>}
      </ul>
    );
  }
  if (action.kind === "save_recipe") {
    const r = p.recipe as { title: string; servings: number; prep_minutes?: number; cook_minutes?: number };
    const ings = (p.ingredients as Ing[]) ?? [];
    const steps = (p.steps as string[]) ?? [];
    return (
      <div className="text-sm">
        <p className="font-semibold">{r.title}</p>
        <p className="text-muted">{r.servings} servings{r.prep_minutes != null ? ` · ${(r.prep_minutes ?? 0) + (r.cook_minutes ?? 0)} min` : ""} · {ings.length} ingredients · {steps.length} steps</p>
        <p className="mt-1 line-clamp-2">{ings.map((i) => i.name).join(", ")}</p>
        <p className="mt-1 text-muted">Any nutrition is saved as an AI estimate.</p>
      </div>
    );
  }
  const updates = (p.updates as { item_id: string; quantity?: number; notes?: string }[]) ?? [];
  return <p className="text-sm text-muted">{updates.length} item{updates.length === 1 ? "" : "s"} will change. Nothing is removed.</p>;
}

export function ActionCard({ action, onChange }: { action: PendingAction; onChange: (a: PendingAction) => void }) {
  const [busy, setBusy] = useState<"apply" | "dismiss" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const meta = META[action.kind] ?? META.add_items;
  const Icon = meta.icon;

  async function decide(decision: "apply" | "dismiss") {
    setBusy(decision); setError(null);
    try {
      const res = await apiFetch(`/api/assistant/actions/${action.id}`, { method: "POST", body: JSON.stringify({ decision }) });
      const body = await res.json();
      if (!res.ok) { setError(body.error ?? "Could not apply."); if (body.status === "failed") onChange({ ...action, status: "failed", result: { message: body.error } }); return; }
      onChange({ ...action, status: body.status, result: body.result ?? null });
    } catch {
      setError("You appear to be offline. Try again when you're connected.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-3xl border border-line bg-surface p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-brand-soft text-brand"><Icon className="h-4 w-4" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">{meta.label}</p>
          <p className="font-medium leading-snug">{action.summary}</p>
        </div>
        {action.status === "applied" && <Badge tone="brand">Applied</Badge>}
        {action.status === "dismissed" && <Badge>Dismissed</Badge>}
        {action.status === "failed" && <Badge tone="danger">Failed</Badge>}
      </div>
      <Preview action={action} />
      {action.status === "pending" && (
        <div className="mt-3 flex gap-2">
          <Button size="sm" onClick={() => decide("apply")} loading={busy === "apply"} disabled={!!busy}><Check className="h-4 w-4" /> Apply</Button>
          <Button size="sm" variant="ghost" onClick={() => decide("dismiss")} disabled={!!busy}><X className="h-4 w-4" /> Dismiss</Button>
        </div>
      )}
      {action.status !== "pending" && action.result?.message && (
        <p className="mt-2 text-sm">
          {action.result.message}{" "}
          {action.status === "applied" && action.result.link && <Link href={action.result.link} className="font-semibold text-brand underline-offset-2 hover:underline">Open</Link>}
        </p>
      )}
      {error && <p className="mt-2 text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
