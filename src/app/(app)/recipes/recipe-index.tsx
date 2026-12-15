"use client";

import { Clock, Heart, Plus, Search, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { useAssistant } from "@/components/assistant/assistant-context";
import { Badge, Button, Chip, EmptyState, ErrorNote, Input, PageHeader, Spinner } from "@/components/ui";
import { loadRecipes } from "@/lib/data/recipes";
import { useLive } from "@/lib/data/use-live";
import { RecipeVisual } from "./recipe-visual";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "fav", label: "Favorites" },
  { key: "breakfast", label: "Breakfast" },
  { key: "lunch", label: "Lunch" },
  { key: "dinner", label: "Dinner" },
  { key: "snack", label: "Snacks" },
  { key: "quick", label: "30 min or less" },
];

export function RecipeIndex() {
  const { household } = useApp();
  const { open } = useAssistant();
  const recipes = useLive(() => loadRecipes(household.id), [household.id]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (recipes.data ?? []).filter((r) => {
      const hay = `${r.title} ${r.description ?? ""} ${r.dietary_tags.join(" ")} ${r.meal_types.join(" ")}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
      if (filter === "fav") return r.favorite;
      if (filter === "quick") return (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0) > 0 && (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0) <= 30;
      if (filter !== "all") return r.meal_types.includes(filter);
      return true;
    });
  }, [recipes.data, q, filter]);

  return (
    <div>
      <PageHeader title="Recipes" subtitle="Your household's cookbook" action={<Link href="/recipes/new"><Button size="sm"><Plus className="h-4 w-4" /> New</Button></Link>} />

      <button type="button" onClick={() => open({ prompt: "Suggest 3 new dinner recipes my household would like, within our budget" })}
        className="mb-4 flex w-full items-center gap-3 rounded-3xl bg-brand-soft p-4 text-left text-brand">
        <Sparkles className="h-5 w-5 shrink-0" aria-hidden />
        <span><span className="block font-semibold">Need ideas?</span><span className="block text-sm opacity-80">Ask Cartwise for recipes that fit your household&apos;s tastes and budget.</span></span>
      </button>

      <div className="relative mb-3">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search recipes" className="pl-10" aria-label="Search recipes" />
      </div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {FILTERS.map((f) => <Chip key={f.key} selected={filter === f.key} onClick={() => setFilter(f.key)}>{f.label}</Chip>)}
      </div>

      {recipes.error && <ErrorNote>{recipes.error}</ErrorNote>}
      {recipes.loading ? <Spinner /> : shown.length === 0 ? (
        (recipes.data ?? []).length === 0
          ? <EmptyState title="No recipes yet" body="Add a family favorite, or ask Cartwise to suggest some." action={<Link href="/recipes/new"><Button>Add a recipe</Button></Link>} />
          : <EmptyState title="Nothing matches" body="Try a different search or filter." />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {shown.map((r) => {
            const mins = (r.prep_minutes ?? 0) + (r.cook_minutes ?? 0);
            return (
              <Link key={r.id} href={`/recipes/${r.id}`} className="overflow-hidden rounded-3xl bg-surface shadow-sm ring-1 ring-line">
                <div className="relative">
                  <RecipeVisual url={r.image_url} illustrative={r.image_is_illustrative} title={r.title} className="aspect-[4/3]" />
                  {r.favorite && <Heart className="absolute right-2 top-2 h-5 w-5 fill-danger text-danger drop-shadow" aria-label="Favorite" />}
                </div>
                <div className="p-3">
                  <p className="line-clamp-2 font-semibold leading-snug">{r.title}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted">
                    {mins > 0 && <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" aria-hidden />{mins} min</span>}
                    <span className="flex items-center gap-0.5"><Users className="h-3 w-3" aria-hidden />{r.servings}</span>
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {r.is_sample && <Badge>Sample</Badge>}
                    {r.source === "ai" && <Badge tone="info">AI</Badge>}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
