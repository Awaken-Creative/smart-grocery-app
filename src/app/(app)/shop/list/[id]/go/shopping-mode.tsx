"use client";

import { ArrowLeft, Lightbulb, Minus, Plus, Redo2, Settings2, SkipForward, TriangleAlert, Undo2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useApp } from "@/components/app-context";
import { ItemEditor } from "@/components/item-editor";
import { CheckCircle } from "@/components/item-row";
import { useToast } from "@/components/toast";
import { Badge, Button, Chip, EmptyState, ErrorNote, Field, Input, Sheet, Spinner, Switch } from "@/components/ui";
import { computeCartTotals, formatMoney, parseMoney, savingsSuggestions, type CartItemInput } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { addItem } from "@/lib/data/lists";
import { useList } from "@/lib/data/use-list";
import { PRICE_SOURCE_LABEL } from "@/lib/labels";
import { runOrQueue } from "@/lib/offline-queue";
import { supabase } from "@/lib/supabase/client";
import type { ListItem } from "@/lib/types";

type Filter = "open" | "purchased" | "skipped" | "all";
interface UndoEntry { id: string; before: Partial<ListItem>; label: string }

export function ShoppingMode() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { household, userId } = useApp();
  const { list, items, setItems, categories, patchLocal, error } = useList(id);
  const [filter, setFilter] = useState<Filter>("open");
  const [budget, setBudget] = useState<string>("");
  const [tax, setTax] = useState<string>("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savingsOpen, setSavingsOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [priceFor, setPriceFor] = useState<ListItem | null>(null);
  const undo = useRef<UndoEntry[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [startedAt] = useState(() => new Date().toISOString());

  // Seed the trip budget and tax rate once the list has loaded.
  const [seeded, setSeeded] = useState(false);
  if (list && !seeded) {
    setSeeded(true);
    setBudget((b) => b || (list.budget != null ? String(list.budget) : ""));
    setTax((t) => t || String(list.tax_rate ?? household.default_tax_rate ?? 0));
  }

  const cartInputs: (CartItemInput & { name: string })[] = useMemo(() => items.map((i) => ({
    id: i.id, name: i.name, quantity: i.quantity, estimatedPrice: i.estimated_price, actualPrice: i.actual_price,
    discount: i.discount, taxable: i.taxable, status: i.status, optional: i.optional,
  })), [items]);
  const totals = useMemo(() => computeCartTotals(cartInputs, { taxRatePercent: Number(tax) || 0, budget: budget === "" ? null : Number(budget) }), [cartInputs, tax, budget]);
  const suggestions = useMemo(() => savingsSuggestions(cartInputs, totals), [cartInputs, totals]);

  const visible = useMemo(() => {
    const order = new Map(categories.map((c, i) => [c.id, i]));
    return items
      .filter((i) => filter === "all" || i.status === filter)
      .sort((a, b) => (order.get(a.category_id ?? "") ?? 999) - (order.get(b.category_id ?? "") ?? 999) || a.sort_order - b.sort_order);
  }, [items, filter, categories]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!list) return <Spinner />;

  async function update(item: ListItem, patch: Partial<ListItem>, label: string) {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, item[k as keyof ListItem]])) as Partial<ListItem>;
    undo.current.push({ id: item.id, before, label });
    setUndoCount(undo.current.length);
    patchLocal(item.id, patch);
    try {
      const r = await runOrQueue({ kind: "update", table: "grocery_list_items", id: item.id, values: patch });
      if (r === "queued") toast("Saved offline. It will sync when you reconnect.");
    } catch (e) {
      patchLocal(item.id, before);
      toast(e instanceof Error ? e.message : "Could not save");
    }
  }

  async function undoLast() {
    const last = undo.current.pop();
    setUndoCount(undo.current.length);
    if (!last) return;
    patchLocal(last.id, last.before);
    await runOrQueue({ kind: "update", table: "grocery_list_items", id: last.id, values: last.before });
    toast(`Undid: ${last.label}`);
  }

  const counts = totals.counts;
  const remaining = totals.remainingBudget;

  return (
    <div className="pb-72 pt-[max(env(safe-area-inset-top),8px)]">
      <header className="sticky top-0 z-20 -mx-4 bg-bg/95 px-4 pb-3 pt-2 backdrop-blur">
        <div className="flex items-center gap-2">
          <Link href={`/shop/list/${list.id}`} className="-ml-2 rounded-full p-2 hover:bg-surface-2" aria-label="Exit shopping mode"><ArrowLeft className="h-6 w-6" /></Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{list.name}</h1>
            <p className="text-xs text-muted">{counts.purchased} of {counts.open + counts.purchased} in cart{counts.skipped ? ` · ${counts.skipped} skipped` : ""}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={undoLast} disabled={undoCount === 0} aria-label="Undo last change"><Undo2 className="h-5 w-5" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Budget and tax settings"><Settings2 className="h-5 w-5" /></Button>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-label="Shopping progress" aria-valuenow={Math.round(totals.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${totals.progress * 100}%` }} />
        </div>
        <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
          {([["open", `To buy (${counts.open})`], ["purchased", `In cart (${counts.purchased})`], ["skipped", `Skipped (${counts.skipped})`], ["all", "All"]] as const).map(([f, label]) => (
            <Chip key={f} selected={filter === f} onClick={() => setFilter(f)}>{label}</Chip>
          ))}
        </div>
      </header>

      {visible.length === 0 ? (
        <EmptyState title={filter === "open" ? "Everything's in the cart" : "Nothing here"} body={filter === "open" ? "Finish the trip below to record what you spent." : undefined} />
      ) : (
        <ul className="flex flex-col gap-2">
          {visible.map((item) => {
            const line = totals.lines[item.id];
            return (
              <li key={item.id} className={cn("rounded-3xl bg-surface p-3 ring-1 ring-line/70", item.status === "skipped" && "opacity-60")}>
                <div className="flex items-start gap-3">
                  <CheckCircle size="lg" checked={item.status === "purchased"} label={item.status === "purchased" ? `Take ${item.name} out of the cart` : `Put ${item.name} in the cart`}
                    onClick={() => update(item, { status: item.status === "purchased" ? "open" : "purchased" }, item.status === "purchased" ? `uncheck ${item.name}` : `check ${item.name}`)} />
                  <div className="min-w-0 flex-1">
                    <p className={cn("text-[17px] font-semibold leading-snug", item.status === "purchased" && "line-through opacity-60")}>{item.name}</p>
                    {(item.brand || item.notes) && <p className="truncate text-sm text-muted">{[item.brand, item.notes].filter(Boolean).join(" · ")}</p>}
                    {item.substitution && <p className="text-sm text-muted">If out: {item.substitution}</p>}
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <div className="flex items-center rounded-full bg-surface-2">
                        <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full" aria-label={`Decrease ${item.name}`}
                          onClick={() => item.quantity > 1 && update(item, { quantity: item.quantity - 1 }, `change quantity of ${item.name}`)}><Minus className="h-4 w-4" /></button>
                        <span className="tabular min-w-8 text-center font-semibold">{item.quantity}{item.unit && item.unit !== "each" ? ` ${item.unit}` : ""}</span>
                        <button type="button" className="flex h-9 w-9 items-center justify-center rounded-full" aria-label={`Increase ${item.name}`}
                          onClick={() => update(item, { quantity: item.quantity + 1 }, `change quantity of ${item.name}`)}><Plus className="h-4 w-4" /></button>
                      </div>
                      <button type="button" onClick={() => setPriceFor(item)} className="flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3 text-sm">
                        {item.actual_price != null
                          ? <span className="tabular font-semibold">{formatMoney(item.actual_price)}</span>
                          : item.estimated_price != null
                            ? <><span className="tabular">~{formatMoney(item.estimated_price)}</span><Badge tone="warn">{item.estimated_price_source ? PRICE_SOURCE_LABEL[item.estimated_price_source] : "Estimate"}</Badge></>
                            : <span className="font-medium text-brand">Enter price</span>}
                      </button>
                      {line?.amount != null && item.quantity !== 1 && <span className="tabular text-sm text-muted">= {formatMoney(line.amount)}</span>}
                      {item.discount > 0 && <Badge tone="brand">−{formatMoney(item.discount)}</Badge>}
                      {item.taxable && <Badge>Taxed</Badge>}
                    </div>
                  </div>
                  <button type="button" className="flex flex-col items-center gap-0.5 rounded-2xl px-2 py-1 text-xs text-muted hover:bg-surface-2"
                    onClick={() => update(item, { status: item.status === "skipped" ? "open" : "skipped" }, item.status === "skipped" ? `restore ${item.name}` : `skip ${item.name}`)}
                    aria-label={item.status === "skipped" ? `Restore ${item.name}` : `Skip ${item.name} for now`}>
                    {item.status === "skipped" ? <Redo2 className="h-5 w-5" /> : <SkipForward className="h-5 w-5" />}
                    {item.status === "skipped" ? "Restore" : "Skip"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex justify-center">
        <Button variant="soft" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> Add item</Button>
      </div>

      {/* Totals bar */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface shadow-[0_-8px_24px_rgba(0,0,0,0.06)]">
        <div className="mx-auto max-w-3xl px-4 pt-3">
          {totals.overBudget && (
            <button type="button" onClick={() => setSavingsOpen(true)} className="mb-2 flex w-full items-center gap-2 rounded-2xl bg-danger-soft px-3 py-2 text-left text-sm font-medium text-danger">
              <TriangleAlert className="h-4 w-4 shrink-0" /> Projected {formatMoney(-(remaining ?? 0))} over budget. Nothing was removed. <span className="ml-auto flex items-center gap-1 underline"><Lightbulb className="h-4 w-4" />Ideas</span>
            </button>
          )}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">In cart</p>
              <p className="tabular text-xl font-bold">{formatMoney(totals.cartTotal)}</p>
              <p className="text-[11px] text-muted">{totals.cartTax ? `incl. ${formatMoney(totals.cartTax)} tax` : "no tax yet"}{totals.cartHasEstimates ? " · has estimates" : ""}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Projected</p>
              <p className="tabular text-xl font-bold">{formatMoney(totals.projectedTotal)}</p>
              <p className="text-[11px] text-muted">{totals.unpricedCount ? `${totals.unpricedCount} unpriced` : `subtotal ${formatMoney(totals.projectedSubtotal)}`}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Left</p>
              <p className={cn("tabular text-xl font-bold", totals.overBudget && "text-danger")}>{remaining == null ? "—" : formatMoney(remaining)}</p>
              <p className="text-[11px] text-muted">{budget ? `of ${formatMoney(Number(budget))}` : <button type="button" className="underline" onClick={() => setSettingsOpen(true)}>set budget</button>}</p>
            </div>
          </div>
          <Button block size="lg" className="my-3" onClick={() => setFinishOpen(true)} disabled={counts.purchased === 0}>Finish trip</Button>
        </div>
      </div>

      <PriceSheet item={priceFor} onClose={() => setPriceFor(null)} onSave={(patch) => priceFor && update(priceFor, patch, `price of ${priceFor.name}`)} />

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Trip settings"
        footer={<Button block size="lg" onClick={async () => {
          setSettingsOpen(false);
          await supabase().from("grocery_lists").update({ budget: budget === "" ? null : Number(budget), tax_rate: Number(tax) || 0 }).eq("id", list.id);
        }}>Done</Button>}>
        <div className="flex flex-col gap-4">
          <Field label="Budget for this trip ($)">{(id) => <Input id={id} type="number" min={0} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="No budget" />}</Field>
          <Field label="Sales tax (%)" hint="Applied only to items marked taxable. Tap an item's price to change whether it's taxed.">
            {(id) => <Input id={id} type="number" min={0} max={30} step="0.001" inputMode="decimal" value={tax} onChange={(e) => setTax(e.target.value)} />}
          </Field>
        </div>
      </Sheet>

      <Sheet open={savingsOpen} onClose={() => setSavingsOpen(false)} title="Ways to get back on budget">
        <p className="mb-3 text-sm text-muted">Cartwise never removes items for you. These are the easiest places to save; skip any you like, or raise the budget.</p>
        <ul className="flex flex-col gap-2">
          {suggestions.map((s) => {
            const item = items.find((i) => i.id === s.id)!;
            return (
              <li key={s.id} className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2.5">
                <span><span className="block font-medium">{s.name}</span><span className="text-xs text-muted">{s.reason} · {formatMoney(s.amount)}</span></span>
                <Button size="sm" variant="secondary" onClick={() => update(item, { status: "skipped" }, `skip ${item.name}`)}>Skip</Button>
              </li>
            );
          })}
        </ul>
      </Sheet>

      <ItemEditor open={adding} onClose={() => setAdding(false)} item={null} categories={categories} stores={[]} title="Add while shopping"
        onSave={async (patch) => {
          const row = await addItem(list, categories, { ...patch, name: patch.name! });
          setItems((cur) => cur.some((i) => i.id === row.id) ? cur : [...cur, row]);
        }} />

      <FinishSheet open={finishOpen} onClose={() => setFinishOpen(false)} totals={totals} items={items} listId={list.id} householdId={list.household_id}
        storeId={list.store_id} budget={budget === "" ? null : Number(budget)} tax={Number(tax) || 0} recurrence={list.recurrence} startedAt={startedAt}
        userId={userId} categories={categories}
        onDone={(msg) => { toast(msg); router.replace("/shop"); }} />
    </div>
  );
}

function PriceSheet({ item, onClose, onSave }: { item: ListItem | null; onClose: () => void; onSave: (p: Partial<ListItem>) => void }) {
  const [price, setPrice] = useState("");
  const [discount, setDiscount] = useState("");
  const [taxable, setTaxable] = useState(false);
  const [sub, setSub] = useState("");
  const [shownItem, setShownItem] = useState<ListItem | null>(null);
  if (item !== shownItem) {
    setShownItem(item);
    if (item) {
      setPrice(item.actual_price != null ? String(item.actual_price) : "");
      setDiscount(item.discount ? String(item.discount) : "");
      setTaxable(item.taxable);
      setSub(item.substitution ?? "");
    }
  }
  return (
    <Sheet open={item !== null} onClose={onClose} title={item ? item.name : ""}
      footer={<Button block size="lg" onClick={() => { onSave({ actual_price: parseMoney(price), discount: parseMoney(discount) ?? 0, taxable, substitution: sub.trim() || null }); onClose(); }}>Save</Button>}>
      {item && (
        <div className="flex flex-col gap-4">
          {item.estimated_price != null && (
            <p className="text-sm text-muted">Estimate: {formatMoney(item.estimated_price)} each{item.estimated_price_source ? ` (${PRICE_SOURCE_LABEL[item.estimated_price_source].toLowerCase()})` : ""}</p>
          )}
          <Field label="Shelf price (each)">{(id) => <Input id={id} autoFocus inputMode="decimal" placeholder="$0.00" value={price} onChange={(e) => setPrice(e.target.value)} />}</Field>
          <Field label="Discount or coupon on this line ($)">{(id) => <Input id={id} inputMode="decimal" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} />}</Field>
          <Switch checked={taxable} onChange={setTaxable} label="Taxable" description="Many groceries are tax-exempt; soda and household items often are not." />
          <Field label="Substituted with">{(id) => <Input id={id} value={sub} onChange={(e) => setSub(e.target.value)} placeholder="e.g. Store brand" />}</Field>
        </div>
      )}
    </Sheet>
  );
}

function FinishSheet({ open, onClose, totals, items, listId, householdId, storeId, budget, tax, recurrence, startedAt, userId, categories, onDone }: {
  open: boolean; onClose: () => void; totals: ReturnType<typeof computeCartTotals>; items: ListItem[]; listId: string; householdId: string;
  storeId: string | null; budget: number | null; tax: number; recurrence: string | null; startedAt: string; userId: string;
  categories: { id: string; name: string }[]; onDone: (msg: string) => void;
}) {
  const [actual, setActual] = useState("");
  const [personal, setPersonal] = useState(false);
  const [nextList, setNextList] = useState(Boolean(recurrence));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    setBusy(true); setError(null);
    const sb = supabase();
    try {
      if (!navigator.onLine) throw new Error("You're offline. Your checked items are saved; finish the trip when you're back online.");
      const { data: session, error: sErr } = await sb.from("shopping_sessions").insert({
        household_id: householdId, list_id: listId, store_id: storeId, started_by: userId, budget, tax_rate: tax, is_personal: personal, started_at: startedAt,
      }).select("id").single();
      if (sErr) throw sErr;
      const purchased = items.filter((i) => i.status === "purchased");
      const payload = purchased.map((i) => ({
        list_item_id: i.id, product_id: i.product_id, name: i.name, quantity: i.quantity, unit: i.unit,
        unit_price: i.actual_price ?? i.estimated_price, discount: i.discount, line_total: totals.lines[i.id]?.amount, tax: totals.lines[i.id]?.tax ?? 0,
        price_is_estimate: i.actual_price == null, category: categories.find((c) => c.id === i.category_id)?.name ?? null,
      }));
      const { error: cErr } = await sb.rpc("complete_shopping_session", {
        p_session_id: session.id, p_subtotal: totals.cartSubtotal, p_tax: totals.cartTax, p_total: totals.cartTotal,
        p_actual_total: parseMoney(actual), p_items: payload,
      });
      if (cErr) throw cErr;
      if (nextList) {
        const { data: list } = await sb.from("grocery_lists").select("*").eq("id", listId).single();
        const { data: created, error } = await sb.from("grocery_lists").insert({
          household_id: householdId, owner_id: userId, name: list.name, kind: list.kind, visibility: list.visibility, store_id: list.store_id,
          budget: list.budget, tax_rate: list.tax_rate, recurrence: list.recurrence,
        }).select("id").single();
        if (error) throw error;
        await sb.from("grocery_list_items").insert(items.map((i) => ({
          list_id: created.id, household_id: householdId, name: i.name, brand: i.brand, quantity: i.quantity, unit: i.unit,
          estimated_price: i.actual_price ?? i.estimated_price, estimated_price_source: i.actual_price != null ? "historical" : i.estimated_price_source,
          category_id: i.category_id, store_id: i.store_id, optional: i.optional, taxable: i.taxable, notes: i.notes,
        })));
      }
      await sb.from("grocery_lists").update({ archived_at: new Date().toISOString() }).eq("id", listId);
      // Items not bought stay on the archived list; nothing is deleted.
      onDone(`Trip saved: ${formatMoney(parseMoney(actual) ?? totals.cartTotal)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : (e as { message?: string }).message ?? "Could not finish the trip");
    } finally {
      setBusy(false);
    }
  }

  const left = items.filter((i) => i.status === "open").length;
  return (
    <Sheet open={open} onClose={onClose} title="Finish trip" footer={<Button block size="lg" onClick={finish} loading={busy}>Save trip</Button>}>
      <div className="flex flex-col gap-4">
        <div className="rounded-2xl bg-surface-2 p-4">
          <div className="flex justify-between text-sm"><span>Subtotal</span><span className="tabular">{formatMoney(totals.cartSubtotal)}</span></div>
          {totals.totalDiscounts > 0 && <div className="flex justify-between text-sm text-brand"><span>Discounts</span><span className="tabular">−{formatMoney(totals.totalDiscounts)}</span></div>}
          <div className="flex justify-between text-sm"><span>Estimated tax ({tax}%)</span><span className="tabular">{formatMoney(totals.cartTax)}</span></div>
          <div className="mt-2 flex justify-between border-t border-line pt-2 font-semibold"><span>Cart total</span><span className="tabular">{formatMoney(totals.cartTotal)}</span></div>
          {totals.cartHasEstimates && <p className="mt-2 text-xs text-warn">Some prices are estimates. Enter the receipt total below for an exact record.</p>}
        </div>
        <Field label="Actual checkout total from the receipt ($)" hint="Optional, but it makes your spending history exact.">
          {(id) => <Input id={id} inputMode="decimal" placeholder={totals.cartTotal.toFixed(2)} value={actual} onChange={(e) => setActual(e.target.value)} />}
        </Field>
        <Switch checked={personal} onChange={setPersonal} label="Personal purchase" description="Counts toward your own spending, not the shared household budget." />
        <Switch checked={nextList} onChange={setNextList} label="Start the next list with these items" description="Copies every item, with today's prices as last-paid prices." />
        {left > 0 && <p className="text-sm text-muted">{left} item{left === 1 ? "" : "s"} not bought will stay on this list in the archive.</p>}
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Sheet>
  );
}
