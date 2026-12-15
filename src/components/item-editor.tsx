"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { formatMoney, parseMoney, unitPrice } from "@/lib/calc";
import { PRICE_SOURCE_HELP, PRICE_SOURCE_LABEL } from "@/lib/labels";
import type { Category, ListItem, PriceSource, Store } from "@/lib/types";
import { Button, Field, Input, Select, Sheet, Switch, Textarea } from "./ui";

export interface ItemDraft {
  name: string;
  brand: string;
  quantity: string;
  unit: string;
  estimated_price: string;
  estimated_price_source: PriceSource | "";
  actual_price: string;
  discount: string;
  coupon_note: string;
  category_id: string;
  store_id: string;
  notes: string;
  substitution: string;
  optional: boolean;
  taxable: boolean;
  package_size: string;
}

export function draftFromItem(i?: ListItem | null): ItemDraft {
  const s = (v: unknown) => (v == null ? "" : String(v));
  return {
    name: s(i?.name), brand: s(i?.brand), quantity: i ? String(i.quantity) : "1", unit: s(i?.unit),
    estimated_price: s(i?.estimated_price), estimated_price_source: i?.estimated_price_source ?? "",
    actual_price: s(i?.actual_price), discount: i?.discount ? String(i.discount) : "", coupon_note: s(i?.coupon_note),
    category_id: s(i?.category_id), store_id: s(i?.store_id), notes: s(i?.notes), substitution: s(i?.substitution),
    optional: Boolean(i?.optional), taxable: Boolean(i?.taxable), package_size: "",
  };
}

export function itemPatchFromDraft(d: ItemDraft, original?: ListItem | null): Partial<ListItem> {
  const est = parseMoney(d.estimated_price);
  const estChanged = original ? est !== original.estimated_price : est != null;
  return {
    name: d.name.trim(),
    brand: d.brand.trim() || null,
    quantity: Math.max(0.001, Number(d.quantity) || 1),
    unit: d.unit.trim() || null,
    estimated_price: est,
    // A price typed by hand is "user entered"; an untouched price keeps its source.
    estimated_price_source: est == null ? null : estChanged ? "user_entered" : (original?.estimated_price_source ?? "user_entered"),
    actual_price: parseMoney(d.actual_price),
    discount: parseMoney(d.discount) ?? 0,
    coupon_note: d.coupon_note.trim() || null,
    category_id: d.category_id || null,
    store_id: d.store_id || null,
    notes: d.notes.trim() || null,
    substitution: d.substitution.trim() || null,
    optional: d.optional,
    taxable: d.taxable,
  };
}

export function ItemEditor({
  open, onClose, item, categories, stores, onSave, onDelete, title,
}: {
  open: boolean;
  onClose: () => void;
  item: ListItem | null;
  categories: Category[];
  stores: Store[];
  onSave: (patch: Partial<ListItem>) => Promise<void>;
  onDelete?: () => Promise<void>;
  title?: string;
}) {
  const [d, setD] = useState<ItemDraft>(draftFromItem(item));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [shown, setShown] = useState({ open, item });
  if (shown.open !== open || shown.item !== item) {
    setShown({ open, item });
    if (open) { setD(draftFromItem(item)); setConfirmDelete(false); }
  }
  const set = (p: Partial<ItemDraft>) => setD((v) => ({ ...v, ...p }));
  const est = parseMoney(d.estimated_price);
  const up = est != null && Number(d.package_size) > 0 && d.unit ? unitPrice(est, Number(d.package_size), d.unit) : null;

  return (
    <Sheet open={open} onClose={onClose} title={title ?? (item ? "Edit item" : "Add item")}
      footer={
        <div className="flex gap-2">
          {item && onDelete && (
            confirmDelete
              ? <Button variant="danger" onClick={async () => { setBusy(true); await onDelete(); setBusy(false); onClose(); }} loading={busy}>Confirm remove</Button>
              : <Button variant="secondary" size="icon" onClick={() => setConfirmDelete(true)} aria-label="Remove item"><Trash2 className="h-5 w-5" /></Button>
          )}
          <Button block size="lg" disabled={!d.name.trim()} loading={busy}
            onClick={async () => { setBusy(true); try { await onSave(itemPatchFromDraft(d, item)); onClose(); } finally { setBusy(false); } }}>
            {item ? "Save" : "Add to list"}
          </Button>
        </div>
      }>
      <div className="flex flex-col gap-4">
        <Field label="Item">{(id) => <Input id={id} autoFocus={!item} value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={160} />}</Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Qty">{(id) => <Input id={id} type="number" min={0.001} step="any" inputMode="decimal" value={d.quantity} onChange={(e) => set({ quantity: e.target.value })} />}</Field>
          <Field label="Unit" className="col-span-2">{(id) => <Input id={id} placeholder="each, lb, oz, pack…" value={d.unit} onChange={(e) => set({ unit: e.target.value })} maxLength={20} />}</Field>
        </div>
        <Field label="Brand">{(id) => <Input id={id} value={d.brand} onChange={(e) => set({ brand: e.target.value })} maxLength={80} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estimated price (each)" hint={item?.estimated_price_source && d.estimated_price === String(item.estimated_price ?? "") ? `${PRICE_SOURCE_LABEL[item.estimated_price_source]}: ${PRICE_SOURCE_HELP[item.estimated_price_source]}` : "Your best guess. Shown as an estimate."}>
            {(id) => <Input id={id} inputMode="decimal" placeholder="$0.00" value={d.estimated_price} onChange={(e) => set({ estimated_price: e.target.value })} />}
          </Field>
          <Field label="Actual price (each)" hint="What the shelf or receipt says.">
            {(id) => <Input id={id} inputMode="decimal" placeholder="$0.00" value={d.actual_price} onChange={(e) => set({ actual_price: e.target.value })} />}
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Discount on this line ($)">{(id) => <Input id={id} inputMode="decimal" value={d.discount} onChange={(e) => set({ discount: e.target.value })} />}</Field>
          <Field label="Package size" hint={up ? `Unit price ${up.label}` : "Optional, in the unit above, for unit price."}>
            {(id) => <Input id={id} type="number" min={0} step="any" inputMode="decimal" value={d.package_size} onChange={(e) => set({ package_size: e.target.value })} />}
          </Field>
        </div>
        <Field label="Coupon or deal note">{(id) => <Input id={id} value={d.coupon_note} onChange={(e) => set({ coupon_note: e.target.value })} maxLength={120} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            {(id) => (
              <Select id={id} value={d.category_id} onChange={(e) => set({ category_id: e.target.value })}>
                <option value="">Uncategorized</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
          </Field>
          <Field label="Store">
            {(id) => (
              <Select id={id} value={d.store_id} onChange={(e) => set({ store_id: e.target.value })}>
                <option value="">Any store</option>
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
        </div>
        <Field label="If it's out, get instead">{(id) => <Input id={id} value={d.substitution} onChange={(e) => set({ substitution: e.target.value })} maxLength={160} />}</Field>
        <Field label="Notes">{(id) => <Textarea id={id} className="min-h-16" value={d.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={500} />}</Field>
        <Switch checked={d.optional} onChange={(v) => set({ optional: v })} label="Optional" description="Nice to have. Suggested first if you go over budget." />
        <Switch checked={d.taxable} onChange={(v) => set({ taxable: v })} label="Taxable" description="Apply sales tax to this item in shopping mode." />
        {est != null && Number(d.quantity) > 1 && <p className="text-sm text-muted">Estimated line total: {formatMoney(est * Number(d.quantity))}</p>}
      </div>
    </Sheet>
  );
}
