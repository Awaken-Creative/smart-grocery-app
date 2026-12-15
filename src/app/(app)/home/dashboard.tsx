"use client";

import { ChevronRight, ListChecks, Sparkles, Store as StoreIcon, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/app-context";
import { useAssistant } from "@/components/assistant/assistant-context";
import { BudgetCard } from "@/components/budget-card";
import { QuickAdd } from "@/components/quick-add";
import { Card, EmptyState, SectionTitle } from "@/components/ui";
import { loadBudgetSummary } from "@/lib/data/budget";
import { loadLists } from "@/lib/data/lists";
import { addDays, isoDate, loadMeals } from "@/lib/data/meals";
import { loadRecipes } from "@/lib/data/recipes";
import { must, useLive } from "@/lib/data/use-live";
import { SLOT_LABEL } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import type { Activity, FavoriteStore } from "@/lib/types";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function Dashboard() {
  const { household, userId, profile, memberName } = useApp();
  const { open } = useAssistant();
  const hid = household.id;
  const budget = useLive(() => loadBudgetSummary(hid, userId), [hid], { table: "transactions", filter: `household_id=eq.${hid}` });
  const lists = useLive(() => loadLists(hid), [hid], { table: "grocery_list_items", filter: `household_id=eq.${hid}` });
  const today = new Date();
  const meals = useLive(() => loadMeals(hid, today, addDays(today, 2)), [hid], { table: "meal_plan_entries", filter: `household_id=eq.${hid}` });
  const activity = useLive(async () => must(await supabase().from("household_activity").select("*").eq("household_id", hid).order("created_at", { ascending: false }).limit(6)) as Activity[], [hid], { table: "household_activity", filter: `household_id=eq.${hid}` });
  const stores = useLive(async () => must(await supabase().from("favorite_stores").select("*, store:stores(*)").eq("household_id", hid).order("is_primary", { ascending: false }).limit(4)) as FavoriteStore[], [hid]);
  const recipes = useLive(() => loadRecipes(hid), [hid]);

  const myMeals = (meals.data ?? []).filter((m) => m.assigned_to.length === 0 || m.assigned_to.includes(userId));
  const firstName = profile.display_name.split(" ")[0];
  const suggested = (recipes.data ?? []).sort((a, b) => Number(b.favorite) - Number(a.favorite)).slice(0, 4);

  return (
    <div className="pt-4">
      <p className="text-sm text-muted">{today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1 className="text-[28px] font-bold leading-tight tracking-tight">{greeting()}{firstName ? `, ${firstName}` : ""}</h1>

      <div className="mt-4 flex flex-col gap-3">
        <BudgetCard summary={budget.data ?? null} />
        <QuickAdd />
      </div>

      <button type="button" onClick={() => open()} className="mt-3 flex w-full items-center gap-3 rounded-3xl bg-ink p-4 text-left text-bg">
        <span className="rounded-2xl bg-brand p-2.5 text-brand-ink"><Sparkles className="h-5 w-5" /></span>
        <span className="flex-1">
          <span className="block font-semibold">Plan meals with Cartwise</span>
          <span className="block text-sm opacity-70">&ldquo;Plan high-protein breakfasts for the work week under $40&rdquo;</span>
        </span>
        <ChevronRight className="h-5 w-5 opacity-60" />
      </button>

      <SectionTitle action={<Link href="/shop" className="text-sm font-semibold text-brand">All lists</Link>}>Active lists</SectionTitle>
      {lists.data && lists.data.length === 0 ? (
        <EmptyState icon={<ListChecks className="h-6 w-6" />} title="No lists yet" body="Add an item above and Cartwise starts your first list." />
      ) : (
        <div className="flex flex-col gap-2">
          {(lists.data ?? []).slice(0, 3).map((l) => (
            <Link key={l.id} href={`/shop/list/${l.id}`}>
              <Card className="flex items-center justify-between py-3.5">
                <div>
                  <p className="font-semibold">{l.name}</p>
                  <p className="text-sm text-muted">{l.open_count} to buy · {l.total_count - l.open_count} done</p>
                </div>
                <ChevronRight className="h-5 w-5 text-muted" />
              </Card>
            </Link>
          ))}
        </div>
      )}

      <SectionTitle action={<Link href="/plan" className="text-sm font-semibold text-brand">Meal plan</Link>}>Coming up</SectionTitle>
      {myMeals.length === 0 ? (
        <EmptyState icon={<UtensilsCrossed className="h-6 w-6" />} title="Nothing planned for today or tomorrow" body="Plan a few meals, or ask Cartwise to plan your week." />
      ) : (
        <Card className="divide-y divide-line p-0">
          {myMeals.slice(0, 5).map((m) => (
            <Link key={m.id} href={m.recipe_id ? `/recipes/${m.recipe_id}` : "/plan"} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="font-medium">{m.title}</p>
                <p className="text-xs text-muted">{m.plan_date === isoDate(today) ? "Today" : new Date(m.plan_date + "T12:00").toLocaleDateString(undefined, { weekday: "long" })} · {SLOT_LABEL[m.slot]}</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted" />
            </Link>
          ))}
        </Card>
      )}

      {suggested.length > 0 && (
        <>
          <SectionTitle action={<Link href="/recipes" className="text-sm font-semibold text-brand">Recipes</Link>}>From your recipes</SectionTitle>
          <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1">
            {suggested.map((r) => (
              <Link key={r.id} href={`/recipes/${r.id}`} className="w-44 shrink-0 snap-start">
                <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-brand-soft">
                  {r.image_url
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <img src={r.image_url} alt="" className="h-full w-full object-cover" />
                    : <div className="flex h-full items-center justify-center text-brand"><UtensilsCrossed className="h-8 w-8" /></div>}
                </div>
                <p className="mt-1.5 line-clamp-2 text-sm font-semibold">{r.title}</p>
              </Link>
            ))}
          </div>
        </>
      )}

      {(stores.data?.length ?? 0) > 0 && (
        <>
          <SectionTitle action={<Link href="/shop/stores" className="text-sm font-semibold text-brand">Stores</Link>}>Your stores</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {stores.data!.map((f) => (
              <Link key={f.id} href="/shop/stores" className="inline-flex h-10 items-center gap-2 rounded-full bg-surface px-4 text-sm font-medium ring-1 ring-line">
                <StoreIcon className="h-4 w-4 text-brand" /> {f.store?.name}
              </Link>
            ))}
          </div>
        </>
      )}

      <SectionTitle>Household activity</SectionTitle>
      {(activity.data?.length ?? 0) === 0 ? (
        <p className="px-1 text-sm text-muted">Changes by anyone in {household.name} show up here.</p>
      ) : (
        <Card className="divide-y divide-line p-0">
          {activity.data!.map((a) => (
            <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <span><span className="font-semibold">{memberName(a.actor_id)}</span> {a.summary}</span>
              <span className="shrink-0 text-xs text-muted">{timeAgo(a.created_at)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
