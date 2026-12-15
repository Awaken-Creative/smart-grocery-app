"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { addItem, defaultListFor, loadCategories } from "@/lib/data/lists";
import { useApp } from "./app-context";
import { useToast } from "./toast";

/** One-line add to the household's current list, from anywhere. */
export function QuickAdd() {
  const { household, userId } = useApp();
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const [list, cats] = await Promise.all([defaultListFor(household.id, userId), loadCategories(household.id)]);
      await addItem(list, cats, { name });
      toast(`Added ${name.trim()} to ${list.name}`);
      setName("");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add item");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex items-center gap-2 rounded-full bg-surface p-1.5 pl-5 ring-1 ring-line">
      <label htmlFor="quick-add" className="sr-only">Quick add a grocery item</label>
      <input id="quick-add" value={name} onChange={(e) => setName(e.target.value)} placeholder="Add an item, e.g. bananas" maxLength={160}
        className="h-10 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted/70" />
      <button type="submit" disabled={busy || !name.trim()} className="flex h-10 w-10 items-center justify-center rounded-full bg-brand text-brand-ink disabled:opacity-40" aria-label="Add item">
        <Plus className="h-5 w-5" />
      </button>
    </form>
  );
}
