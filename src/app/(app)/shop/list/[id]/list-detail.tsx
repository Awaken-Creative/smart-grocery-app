"use client";

import { ArrowLeft, Copy, MoreHorizontal, Play, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { useAssistant } from "@/components/assistant/assistant-context";
import { ItemEditor } from "@/components/item-editor";
import { ItemRow } from "@/components/item-row";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, Select, Sheet, Spinner } from "@/components/ui";
import { computeCartTotals, formatMoney } from "@/lib/calc";
import { addItem } from "@/lib/data/lists";
import { useList } from "@/lib/data/use-list";
import { must, useLive } from "@/lib/data/use-live";
import { LIST_KIND_LABEL } from "@/lib/labels";
import { runOrQueue } from "@/lib/offline-queue";
import { supabase } from "@/lib/supabase/client";
import type { ListItem, Store } from "@/lib/types";

export function ListDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { household, userId, role, memberName } = useApp();
  const { open: openAssistant } = useAssistant();
  const { list, setList, items, setItems, categories, error, patchLocal } = useList(id);
  const stores = useLive(async () => must(await supabase().from("stores").select("*").or(`household_id.eq.${household.id},household_id.is.null`).order("name")) as Store[], [household.id]);
  const [editing, setEditing] = useState<ListItem | null | "new">(null);
  const [quick, setQuick] = useState("");
  const [menu, setMenu] = useState(false);

  const totals = useMemo(() => computeCartTotals(items.map((i) => ({
    id: i.id, quantity: i.quantity, estimatedPrice: i.estimated_price, actualPrice: i.actual_price,
    discount: i.discount, taxable: i.taxable, status: i.status, optional: i.optional,
  })), { taxRatePercent: Number(list?.tax_rate ?? household.default_tax_rate), budget: list?.budget != null ? Number(list.budget) : null }), [items, list, household.default_tax_rate]);

  const groups = useMemo(() => {
    const open = items.filter((i) => i.status === "open");
    const byCat = new Map<string, ListItem[]>();
    for (const i of open) {
      const key = i.category_id ?? "none";
      byCat.set(key, [...(byCat.get(key) ?? []), i]);
    }
    const order = [...categories.map((c) => c.id), "none"];
    return order.filter((k) => byCat.has(k)).map((k) => ({ key: k, name: categories.find((c) => c.id === k)?.name ?? "Other", items: byCat.get(k)! }));
  }, [items, categories]);
  const finished = items.filter((i) => i.status !== "open");

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (list === undefined) return <Spinner />;
  if (list === null) return <EmptyState title="List not found" body="It may have been deleted, or it's a private list." action={<Link href="/shop" className="font-semibold text-brand">Back to lists</Link>} />;

  async function toggle(item: ListItem) {
    const status = item.status === "purchased" ? "open" : "purchased";
    patchLocal(item.id, { status });
    try {
      await runOrQueue({ kind: "update", table: "grocery_list_items", id: item.id, values: { status } });
    } catch (e) {
      patchLocal(item.id, { status: item.status });
      toast(e instanceof Error ? e.message : "Could not update");
    }
  }

  async function saveItem(patch: Partial<ListItem>) {
    if (editing === "new") {
      const row = await addItem(list!, categories, { ...patch, name: patch.name! });
      setItems((cur) => cur.some((i) => i.id === row.id) ? cur : [...cur, row]);
    } else if (editing) {
      patchLocal(editing.id, patch);
      await runOrQueue({ kind: "update", table: "grocery_list_items", id: editing.id, values: patch });
    }
  }

  async function removeItem(item: ListItem) {
    setItems((cur) => cur.filter((i) => i.id !== item.id));
    const { error } = await supabase().from("grocery_list_items").delete().eq("id", item.id);
    if (error) { toast(error.message); return; }
    toast(`Removed ${item.name}`, {
      label: "Undo",
      onClick: async () => {
        const { id: _id, ...rest } = item;
        void _id;
        await supabase().from("grocery_list_items").insert({ ...rest, id: item.id });
      },
    });
  }

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault();
    const name = quick.trim();
    if (!name) return;
    setQuick("");
    try {
      const row = await addItem(list!, categories, { name });
      setItems((cur) => cur.some((i) => i.id === row.id) ? cur : [...cur, row]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add");
    }
  }

  return (
    <div className="pt-3">
      <div className="mb-2 flex items-center justify-between">
        <Link href="/shop" className="-ml-2 rounded-full p-2 hover:bg-surface-2" aria-label="Back to lists"><ArrowLeft className="h-5 w-5" /></Link>
        <button type="button" onClick={() => setMenu(true)} className="rounded-full p-2 hover:bg-surface-2" aria-label="List options"><MoreHorizontal className="h-5 w-5" /></button>
      </div>
      <h1 className="text-[28px] font-bold leading-tight tracking-tight">{list.name}</h1>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <Badge>{LIST_KIND_LABEL[list.kind]}</Badge>
        {list.visibility === "private" && <Badge tone="info">Private</Badge>}
        {list.store_id && <Badge tone="brand">{stores.data?.find((s) => s.id === list.store_id)?.name ?? "Store"}</Badge>}
        {list.is_sample && <Badge tone="warn">Sample data</Badge>}
      </div>

      <Card className="mt-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm text-muted">Estimated total</p>
            <p className="tabular text-3xl font-bold">{formatMoney(totals.projectedTotal)}</p>
            <p className="text-xs text-muted">
              {totals.counts.open} to buy{totals.unpricedCount ? ` · ${totals.unpricedCount} without a price` : ""}{totals.projectedTax ? ` · incl. ${formatMoney(totals.projectedTax)} tax` : ""}
            </p>
          </div>
          {list.budget != null && (
            <div className="text-right">
              <p className="text-sm text-muted">Budget</p>
              <p className={totals.overBudget ? "font-semibold text-danger" : "font-semibold"}>{formatMoney(Number(list.budget))}</p>
            </div>
          )}
        </div>
        <Button block size="lg" className="mt-4" onClick={() => router.push(`/shop/list/${list.id}/go`)} disabled={items.length === 0}>
          <Play className="h-5 w-5" /> Start shopping
        </Button>
      </Card>

      <form onSubmit={quickAdd} className="mt-4 flex gap-2">
        <label htmlFor="list-quick" className="sr-only">Add an item</label>
        <Input id="list-quick" value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Add an item" maxLength={160} />
        <Button type="submit" size="icon" aria-label="Add" disabled={!quick.trim()}><Plus className="h-5 w-5" /></Button>
      </form>

      {items.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="This list is empty" body="Add items above, or ask Cartwise to build a list from your meal plan."
            action={<Button variant="soft" onClick={() => openAssistant({ listId: list.id })}><Sparkles className="h-4 w-4" /> Ask Cartwise</Button>} />
        </div>
      ) : (
        <div className="mt-2">
          {groups.map((g) => (
            <section key={g.key} className="mt-4">
              <h2 className="mb-1.5 px-1 text-sm font-semibold uppercase tracking-wide text-muted">{g.name}</h2>
              <Card className="p-0"><ul className="divide-y divide-line">
                {g.items.map((i) => <ItemRow key={i.id} item={i} onToggle={() => toggle(i)} onOpen={() => setEditing(i)} addedBy={i.added_by && i.added_by !== userId ? `added by ${memberName(i.added_by)}` : undefined} />)}
              </ul></Card>
            </section>
          ))}
          {finished.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-1.5 px-1 text-sm font-semibold uppercase tracking-wide text-muted">Done ({finished.length})</h2>
              <Card className="p-0"><ul className="divide-y divide-line">
                {finished.map((i) => <ItemRow key={i.id} item={i} onToggle={() => toggle(i)} onOpen={() => setEditing(i)} addedBy={i.purchased_by ? `bought by ${memberName(i.purchased_by)}` : undefined} />)}
              </ul></Card>
            </section>
          )}
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+150px)] z-20 flex justify-center md:bottom-8">
        <Button size="lg" className="pointer-events-auto shadow-lg shadow-brand/30" onClick={() => setEditing("new")}><Plus className="h-5 w-5" /> Add item</Button>
      </div>

      <ItemEditor open={editing !== null} onClose={() => setEditing(null)} item={editing === "new" ? null : editing}
        categories={categories} stores={stores.data ?? []} onSave={saveItem}
        onDelete={editing && editing !== "new" ? () => removeItem(editing) : undefined} />

      <ListSettings open={menu} onClose={() => setMenu(false)} list={list} stores={stores.data ?? []}
        canDelete={list.owner_id === userId || role !== "member"}
        onSaved={(l) => setList(l)}
        onDuplicate={async () => {
          const { data, error } = await supabase().from("grocery_lists").insert({
            household_id: list.household_id, owner_id: userId, name: `${list.name} (copy)`, kind: list.kind, visibility: list.visibility,
            store_id: list.store_id, budget: list.budget, tax_rate: list.tax_rate, recurrence: list.recurrence,
          }).select("id").single();
          if (error) { toast(error.message); return; }
          if (items.length) {
            await supabase().from("grocery_list_items").insert(items.map((i) => ({
              list_id: data.id, household_id: list.household_id, name: i.name, brand: i.brand, quantity: i.quantity, unit: i.unit,
              estimated_price: i.actual_price ?? i.estimated_price, estimated_price_source: i.actual_price != null ? "historical" : i.estimated_price_source,
              category_id: i.category_id, store_id: i.store_id, optional: i.optional, taxable: i.taxable, notes: i.notes, recipe_id: i.recipe_id,
            })));
          }
          router.push(`/shop/list/${data.id}`);
        }}
        onDeleted={() => router.replace("/shop")} />
    </div>
  );
}

function ListSettings({ open, onClose, list, stores, canDelete, onSaved, onDuplicate, onDeleted }: {
  open: boolean; onClose: () => void; list: NonNullable<ReturnType<typeof useList>["list"]>; stores: Store[]; canDelete: boolean;
  onSaved: (l: NonNullable<ReturnType<typeof useList>["list"]>) => void; onDuplicate: () => Promise<void>; onDeleted: () => void;
}) {
  const [f, setF] = useState({ name: list.name, visibility: list.visibility, store_id: list.store_id ?? "", budget: list.budget?.toString() ?? "", tax_rate: list.tax_rate?.toString() ?? "", recurrence: list.recurrence ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const { userId } = useApp();

  async function save(extra: Record<string, unknown> = {}) {
    setBusy(true); setError(null);
    const { data, error } = await supabase().from("grocery_lists").update({
      name: f.name.trim(), visibility: f.visibility, store_id: f.store_id || null, budget: f.budget ? Number(f.budget) : null,
      tax_rate: f.tax_rate === "" ? null : Number(f.tax_rate), recurrence: f.recurrence || null, ...extra,
    }).eq("id", list.id).select().single();
    setBusy(false);
    if (error) { setError(error.message); return; }
    onSaved(data);
    onClose();
  }

  return (
    <Sheet open={open} onClose={onClose} title="List settings" footer={<Button block size="lg" onClick={() => save()} loading={busy} disabled={!f.name.trim()}>Save</Button>}>
      <div className="flex flex-col gap-4">
        <Field label="Name">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Who can see it">
            {(id) => (
              <Select id={id} value={f.visibility} disabled={list.owner_id !== userId} onChange={(e) => setF({ ...f, visibility: e.target.value as typeof f.visibility })}>
                <option value="household">Household</option><option value="private">Only the owner</option>
              </Select>
            )}
          </Field>
          <Field label="Store">
            {(id) => (
              <Select id={id} value={f.store_id} onChange={(e) => setF({ ...f, store_id: e.target.value })}>
                <option value="">Any store</option>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Budget ($)">{(id) => <Input id={id} type="number" min={0} inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} />}</Field>
          <Field label="Tax (%)">{(id) => <Input id={id} type="number" min={0} max={30} step="0.001" inputMode="decimal" value={f.tax_rate} onChange={(e) => setF({ ...f, tax_rate: e.target.value })} />}</Field>
          <Field label="Repeats">
            {(id) => (
              <Select id={id} value={f.recurrence} onChange={(e) => setF({ ...f, recurrence: e.target.value })}>
                <option value="">No</option><option value="weekly">Weekly</option><option value="biweekly">2 weeks</option><option value="monthly">Monthly</option>
              </Select>
            )}
          </Field>
        </div>
        <ErrorNote>{error}</ErrorNote>
        <div className="flex flex-col gap-2 border-t border-line pt-4">
          <Button variant="secondary" onClick={onDuplicate}><Copy className="h-4 w-4" /> Duplicate list</Button>
          <Button variant="secondary" onClick={() => save({ archived_at: list.archived_at ? null : new Date().toISOString() })}>{list.archived_at ? "Restore from archive" : "Archive list"}</Button>
          {canDelete && (confirm
            ? <Button variant="danger" onClick={async () => { const { error } = await supabase().from("grocery_lists").delete().eq("id", list.id); if (error) setError(error.message); else onDeleted(); }}>Delete list and all its items</Button>
            : <Button variant="ghost" className="text-danger" onClick={() => setConfirm(true)}>Delete list…</Button>)}
        </div>
      </div>
    </Sheet>
  );
}
