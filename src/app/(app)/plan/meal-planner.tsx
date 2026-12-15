"use client";

import { Check, ChevronLeft, ChevronRight, Clock, ListPlus, Plus, Sparkles, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { AddToListSheet, type ListItemDraft } from "@/components/add-to-list-sheet";
import { useApp } from "@/components/app-context";
import { useAssistant } from "@/components/assistant/assistant-context";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, Chip, ErrorNote, Field, Input, PageHeader, Select, Sheet, Spinner, Textarea } from "@/components/ui";
import { Avatar } from "@/components/user-menu";
import { roundQuantity, scaleIngredients } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { addDays, isoDate, loadMeals, SLOT_ORDER, startOfWeek } from "@/lib/data/meals";
import { loadRecipes } from "@/lib/data/recipes";
import { must, useLive } from "@/lib/data/use-live";
import { SLOT_LABEL } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import type { MealPlanEntry, MealSlot } from "@/lib/types";

function parseIso(s: string | null): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function MealPlanner() {
  const { household, members, memberName } = useApp();
  const { open: openAssistant } = useAssistant();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const weekParam = parseIso(params.get("week"));
  const today = isoDate(new Date());
  const weekStart = startOfWeek(weekParam ?? new Date());
  const weekIso = isoDate(weekStart);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const [selected, setSelected] = useState<string | null>(null);
  const day = selected && days.some((d) => isoDate(d) === selected) ? selected : (days.some((d) => isoDate(d) === today) ? today : isoDate(weekParam ?? weekStart));

  const meals = useLive(() => loadMeals(household.id, weekStart, addDays(weekStart, 7)), [household.id, weekIso], { table: "meal_plan_entries", filter: `household_id=eq.${household.id}` });
  const [editing, setEditing] = useState<Partial<MealPlanEntry> | null>(null);
  const [listItems, setListItems] = useState<ListItemDraft[] | null>(null);
  const [building, setBuilding] = useState(false);

  const byDay = useMemo(() => {
    const m = new Map<string, MealPlanEntry[]>();
    for (const e of meals.data ?? []) m.set(e.plan_date, [...(m.get(e.plan_date) ?? []), e]);
    return m;
  }, [meals.data]);

  const goWeek = (delta: number) => { setSelected(null); router.replace(`/plan?week=${isoDate(addDays(weekStart, delta * 7))}`); };

  async function setStatus(e: MealPlanEntry, status: MealPlanEntry["status"]) {
    const { error } = await supabase().from("meal_plan_entries").update({ status }).eq("id", e.id);
    if (error) toast(error.message); else meals.reload();
  }

  async function buildList() {
    setBuilding(true);
    try {
      const planned = (meals.data ?? []).filter((e) => e.recipe_id && e.status === "planned" && e.plan_date >= today);
      if (planned.length === 0) { toast("No upcoming meals with recipes this week."); return; }
      const ids = [...new Set(planned.map((e) => e.recipe_id!))];
      const sb = supabase();
      const [recipes, ings] = await Promise.all([
        sb.from("recipes").select("id, servings").in("id", ids),
        sb.from("recipe_ingredients").select("recipe_id, name, quantity, unit, optional").in("recipe_id", ids),
      ]);
      const servingsOf = new Map(must(recipes).map((r) => [r.id as string, Number(r.servings)]));
      // Combine the same ingredient (same name and unit) across meals.
      const combined = new Map<string, ListItemDraft>();
      for (const e of planned) {
        const base = servingsOf.get(e.recipe_id!) ?? 1;
        const list = must(ings).filter((i) => i.recipe_id === e.recipe_id && !i.optional)
          .map((i) => ({ name: i.name as string, quantity: i.quantity == null ? null : Number(i.quantity), unit: (i.unit as string | null) ?? null }));
        for (const i of scaleIngredients(list, base, Number(e.servings))) {
          const key = `${i.name.trim().toLowerCase()}|${(i.unit ?? "").toLowerCase()}`;
          const prev = combined.get(key);
          if (prev) prev.quantity = prev.quantity == null || i.quantity == null ? prev.quantity ?? i.quantity : roundQuantity(prev.quantity + i.quantity);
          else combined.set(key, { key, name: i.name, quantity: i.quantity, unit: i.unit, notes: "From this week's meal plan" });
        }
      }
      setListItems([...combined.values()].sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    } finally {
      setBuilding(false);
    }
  }

  const dayMeals = byDay.get(day) ?? [];
  const weekLabel = `${weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${addDays(weekStart, 6).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;

  return (
    <div>
      <PageHeader title="Meal Plan" subtitle={weekLabel}
        action={<div className="flex gap-1">
          <Button variant="secondary" size="icon" aria-label="Previous week" onClick={() => goWeek(-1)}><ChevronLeft className="h-5 w-5" /></Button>
          <Button variant="secondary" size="icon" aria-label="Next week" onClick={() => goWeek(1)}><ChevronRight className="h-5 w-5" /></Button>
        </div>} />

      <div className="mb-4 grid grid-cols-7 gap-1.5" role="tablist" aria-label="Days">
        {days.map((d) => {
          const iso = isoDate(d);
          const active = iso === day;
          const count = byDay.get(iso)?.length ?? 0;
          return (
            <button key={iso} type="button" role="tab" aria-selected={active} onClick={() => setSelected(iso)}
              className={cn("flex flex-col items-center gap-0.5 rounded-2xl py-2 transition", active ? "bg-brand text-brand-ink" : "bg-surface ring-1 ring-line")}>
              <span className={cn("text-[11px] font-medium", active ? "opacity-90" : "text-muted")}>{d.toLocaleDateString(undefined, { weekday: "short" })}</span>
              <span className="text-lg font-bold leading-none">{d.getDate()}</span>
              <span className={cn("mt-0.5 h-1.5 w-1.5 rounded-full", count ? (active ? "bg-brand-ink" : "bg-brand") : "bg-transparent")} aria-label={count ? `${count} meals` : undefined} />
              {iso === today && !active && <span className="sr-only">Today</span>}
            </button>
          );
        })}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-2">
        <Button variant="soft" onClick={() => openAssistant({ prompt: `Plan meals for the week of ${weekIso} (Monday) to ${isoDate(addDays(weekStart, 6))}. Ask me anything you need first.` })}>
          <Sparkles className="h-4 w-4" /> Plan with AI
        </Button>
        <Button variant="secondary" onClick={buildList} loading={building}><ListPlus className="h-4 w-4" /> Grocery list</Button>
      </div>

      {meals.error && <ErrorNote>{meals.error}</ErrorNote>}
      {meals.loading ? <Spinner /> : (
        <div className="flex flex-col gap-4">
          {SLOT_ORDER.map((slot) => {
            const entries = dayMeals.filter((e) => e.slot === slot);
            if (entries.length === 0 && (slot === "snack" || slot === "post_workout")) {
              return null;
            }
            return (
              <section key={slot}>
                <div className="mb-1.5 flex items-center justify-between">
                  <h2 className="font-semibold">{SLOT_LABEL[slot]}</h2>
                  <button type="button" className="flex items-center gap-1 text-sm font-semibold text-brand" onClick={() => setEditing({ plan_date: day, slot, servings: 1, assigned_to: [] })}>
                    <Plus className="h-4 w-4" /> Add
                  </button>
                </div>
                {entries.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-3 text-sm text-muted">Nothing planned</p>
                ) : entries.map((e) => (
                  <Card key={e.id} className={cn("mb-2 flex items-center gap-3 py-3", e.status !== "planned" && "opacity-70")}>
                    <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing(e)}>
                      <p className={cn("truncate font-semibold", e.status === "skipped" && "line-through")}>{e.title}</p>
                      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                        <span>{Number(e.servings)} serving{Number(e.servings) === 1 ? "" : "s"}</span>
                        {e.recipe && (e.recipe.prep_minutes || e.recipe.cook_minutes) ? <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" />{(e.recipe.prep_minutes ?? 0) + (e.recipe.cook_minutes ?? 0)} min</span> : null}
                        <span>{e.assigned_to.length === 0 ? "Everyone" : e.assigned_to.map(memberName).join(", ")}</span>
                        {e.status === "consumed" && <Badge tone="brand">Eaten</Badge>}
                        {e.status === "skipped" && <Badge>Skipped</Badge>}
                      </p>
                    </button>
                    {e.recipe_id && <Link href={`/recipes/${e.recipe_id}`} className="text-sm font-semibold text-brand">Recipe</Link>}
                    {e.status === "planned"
                      ? <Button variant="secondary" size="icon" aria-label={`Mark ${e.title} as eaten`} onClick={() => setStatus(e, "consumed")}><Check className="h-5 w-5" /></Button>
                      : <Button variant="ghost" size="icon" aria-label={`Undo, mark ${e.title} as planned`} onClick={() => setStatus(e, "planned")}><Undo2 className="h-5 w-5" /></Button>}
                  </Card>
                ))}
              </section>
            );
          })}
          <div className="flex flex-wrap gap-2">
            {(["snack", "post_workout"] as const).filter((s) => !dayMeals.some((e) => e.slot === s)).map((s) => (
              <Chip key={s} onClick={() => setEditing({ plan_date: day, slot: s, servings: 1, assigned_to: [] })}>+ {SLOT_LABEL[s]}</Chip>
            ))}
          </div>
        </div>
      )}

      <EntrySheet entry={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); meals.reload(); }} members={members.map((m) => ({ id: m.user_id, name: memberName(m.user_id), avatar: m.profile?.avatar_url ?? null }))} />
      <AddToListSheet open={listItems != null} onClose={() => setListItems(null)} items={listItems ?? []} title="Groceries for this week's meals" />
    </div>
  );
}

function EntrySheet({ entry, onClose, onSaved, members }: {
  entry: Partial<MealPlanEntry> | null; onClose: () => void; onSaved: () => void;
  members: { id: string; name: string; avatar: string | null }[];
}) {
  const { household } = useApp();
  const recipes = useLive(() => (entry ? loadRecipes(household.id) : Promise.resolve([])), [household.id, entry != null]);
  const [form, setForm] = useState<Partial<MealPlanEntry>>({});
  const [shownFor, setShownFor] = useState<Partial<MealPlanEntry> | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (entry !== shownFor) {
    setShownFor(entry);
    if (entry) { setForm({ ...entry }); setError(null); setConfirmDelete(false); }
  }
  const set = (p: Partial<MealPlanEntry>) => setForm((f) => ({ ...f, ...p }));
  const isNew = !form.id;

  function pickRecipe(id: string) {
    const r = recipes.data?.find((x) => x.id === id);
    set({ recipe_id: id || null, title: r ? r.title : form.title, servings: r && isNew ? r.servings : form.servings });
  }

  async function save() {
    setError(null);
    if (!form.title?.trim()) { setError("Give the meal a name or pick a recipe."); return; }
    if (!(Number(form.servings) > 0)) { setError("Servings must be more than zero."); return; }
    setBusy(true);
    const row = { plan_date: form.plan_date, slot: form.slot, title: form.title.trim(), recipe_id: form.recipe_id ?? null, servings: Number(form.servings), assigned_to: form.assigned_to ?? [], notes: form.notes?.trim() || null };
    const sb = supabase();
    const { error: e } = isNew ? await sb.from("meal_plan_entries").insert({ ...row, household_id: household.id }) : await sb.from("meal_plan_entries").update(row).eq("id", form.id!);
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error: e } = await supabase().from("meal_plan_entries").delete().eq("id", form.id!);
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  const assigned = form.assigned_to ?? [];
  const toggleMember = (id: string) => set({ assigned_to: assigned.includes(id) ? assigned.filter((x) => x !== id) : [...assigned, id] });

  return (
    <Sheet open={entry != null} onClose={onClose} title={isNew ? `Add ${SLOT_LABEL[form.slot ?? "dinner"]?.toLowerCase() ?? "meal"}` : "Edit meal"}
      footer={confirmDelete
        ? <div className="flex gap-2"><Button variant="secondary" block onClick={() => setConfirmDelete(false)}>Keep it</Button><Button variant="danger" block loading={busy} onClick={remove}>Remove meal</Button></div>
        : <div className="flex gap-2">{!isNew && <Button variant="danger" size="icon" aria-label="Remove meal" onClick={() => setConfirmDelete(true)}><Trash2 className="h-4 w-4" /></Button>}<Button block onClick={save} loading={busy}>{isNew ? "Add to plan" : "Save"}</Button></div>}>
      <div className="flex flex-col gap-3">
        {confirmDelete && <p className="rounded-2xl bg-danger-soft p-3 text-sm text-danger">Remove “{form.title}” from the plan? The recipe itself is kept.</p>}
        <Field label="Recipe">{(id) => (
          <Select id={id} value={form.recipe_id ?? ""} onChange={(e) => pickRecipe(e.target.value)} disabled={recipes.loading}>
            <option value="">No recipe (just a name)</option>
            {(recipes.data ?? []).map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </Select>
        )}</Field>
        <Field label="Meal name">{(id) => <Input id={id} value={form.title ?? ""} onChange={(e) => set({ title: e.target.value })} placeholder="Leftovers, takeout, tacos…" maxLength={140} />}</Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Day" className="col-span-2">{(id) => <Input id={id} type="date" value={form.plan_date ?? ""} onChange={(e) => set({ plan_date: e.target.value })} />}</Field>
          <Field label="Servings">{(id) => <Input id={id} inputMode="decimal" value={form.servings ?? ""} onChange={(e) => set({ servings: e.target.value as unknown as number })} />}</Field>
        </div>
        <Field label="Meal">{(id) => (
          <Select id={id} value={form.slot ?? "dinner"} onChange={(e) => set({ slot: e.target.value as MealSlot })}>
            {Object.entries(SLOT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}</Field>
        <div>
          <p className="mb-1.5 text-sm font-medium">Who it&apos;s for</p>
          <div className="flex flex-wrap gap-2">
            <Chip selected={assigned.length === 0} onClick={() => set({ assigned_to: [] })}>Everyone</Chip>
            {members.map((m) => (
              <Chip key={m.id} selected={assigned.includes(m.id)} onClick={() => toggleMember(m.id)}>
                <span className="flex items-center gap-1.5"><Avatar name={m.name} url={m.avatar} size={20} />{m.name}</span>
              </Chip>
            ))}
          </div>
        </div>
        <Field label="Notes">{(id) => <Textarea id={id} rows={2} value={form.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} placeholder="Make extra for lunches" />}</Field>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}
