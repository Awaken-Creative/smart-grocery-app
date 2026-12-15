"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Button, ErrorNote, Field, Input, Select, Sheet, Spinner } from "@/components/ui";
import { formatQuantity } from "@/lib/calc";
import { addItem, loadCategories, loadLists } from "@/lib/data/lists";
import { useLive } from "@/lib/data/use-live";
import { supabase } from "@/lib/supabase/client";

export interface ListItemDraft {
  key: string;
  name: string;
  quantity: number | null;
  unit: string | null;
  recipe_id?: string | null;
  notes?: string | null;
}

/**
 * Lets the user pick which ingredients to add and to which list. Prices are not
 * copied from recipes: an ingredient's recipe cost is for the amount used, not
 * the package price. Past prices for the same item are filled in by addItem.
 */
export function AddToListSheet({ open, onClose, items, title = "Add to grocery list" }: { open: boolean; onClose: () => void; items: ListItemDraft[]; title?: string }) {
  const { household, userId } = useApp();
  const toast = useToast();
  const lists = useLive(() => loadLists(household.id), [household.id, open]);
  const [listId, setListId] = useState("");
  const [newName, setNewName] = useState("");
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chosenList = listId || lists.data?.[0]?.id || "new";
  const toggle = (k: string) => setSkip((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  async function add() {
    setBusy(true); setError(null);
    try {
      let list: { id: string; household_id: string; name: string };
      if (chosenList === "new") {
        const { data, error: e } = await supabase().from("grocery_lists").insert({ household_id: household.id, owner_id: userId, name: newName.trim() || "Groceries", kind: "custom", tax_rate: household.default_tax_rate }).select("id, household_id, name").single();
        if (e) throw new Error(e.message);
        list = data;
      } else {
        list = lists.data!.find((l) => l.id === chosenList)!;
      }
      const cats = await loadCategories(household.id);
      const chosen = items.filter((i) => !skip.has(i.key));
      for (const i of chosen) {
        await addItem(list, cats, { name: i.name, quantity: i.quantity ?? 1, unit: i.unit, recipe_id: i.recipe_id ?? null, notes: i.notes ?? null });
      }
      toast(`Added ${chosen.length} item${chosen.length === 1 ? "" : "s"} to ${list.name}`);
      setSkip(new Set());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const count = items.length - skip.size;
  return (
    <Sheet open={open} onClose={onClose} title={title}
      footer={<Button block onClick={add} loading={busy} disabled={count === 0 || lists.loading}>Add {count} item{count === 1 ? "" : "s"}</Button>}>
      {lists.loading ? <Spinner /> : (
        <div className="flex flex-col gap-3">
          <Field label="List">{(id) => (
            <Select id={id} value={chosenList} onChange={(e) => setListId(e.target.value)}>
              {lists.data!.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              <option value="new">New list…</option>
            </Select>
          )}</Field>
          {chosenList === "new" && <Field label="New list name">{(id) => <Input id={id} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Groceries" />}</Field>}
          <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
            {items.map((i) => (
              <li key={i.key}>
                <label className="flex items-center gap-3 px-3 py-2.5">
                  <input type="checkbox" className="h-5 w-5 accent-[var(--brand)]" checked={!skip.has(i.key)} onChange={() => toggle(i.key)} />
                  <span className="flex-1">{i.name}</span>
                  {i.quantity != null && <span className="tabular text-sm text-muted">{formatQuantity(i.quantity)}{i.unit ? ` ${i.unit}` : ""}</span>}
                </label>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted">Uncheck anything you already have. Prices come from your past trips when Cartwise has one.</p>
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      )}
    </Sheet>
  );
}
