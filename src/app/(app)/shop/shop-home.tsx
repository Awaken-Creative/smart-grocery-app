"use client";

import { Archive, ChevronRight, Lock, Plus, Store } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, PageHeader, Select, Sheet, Spinner } from "@/components/ui";
import { loadLists } from "@/lib/data/lists";
import { must, useLive } from "@/lib/data/use-live";
import { LIST_KIND_LABEL } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import type { Store as StoreRow } from "@/lib/types";

export function ShopHome() {
  const { household, userId } = useApp();
  const router = useRouter();
  const [showArchived, setShowArchived] = useState(false);
  const lists = useLive(() => loadLists(household.id, showArchived), [household.id, showArchived], { table: "grocery_list_items", filter: `household_id=eq.${household.id}` });
  const stores = useLive(async () => must(await supabase().from("stores").select("*").eq("household_id", household.id).order("name")) as StoreRow[], [household.id]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", kind: "weekly", visibility: "household", store_id: "", budget: "", recurrence: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create() {
    setBusy(true); setError(null);
    const { data, error } = await supabase().from("grocery_lists").insert({
      household_id: household.id, owner_id: userId, name: form.name.trim(), kind: form.kind, visibility: form.visibility,
      store_id: form.store_id || null, budget: form.budget ? Number(form.budget) : null, recurrence: form.recurrence || null,
      tax_rate: household.default_tax_rate,
    }).select("id").single();
    setBusy(false);
    if (error) { setError(error.message); return; }
    router.push(`/shop/list/${data.id}`);
  }

  return (
    <div>
      <PageHeader title="Shop" subtitle="Lists, stores and shopping trips" action={<Button size="sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New list</Button>} />
      <Link href="/shop/stores">
        <Card className="mb-4 flex items-center gap-3 py-3.5">
          <span className="rounded-2xl bg-brand-soft p-2.5 text-brand"><Store className="h-5 w-5" /></span>
          <span className="flex-1"><span className="block font-semibold">Stores</span><span className="block text-sm text-muted">Favorites, directions and nearby search</span></span>
          <ChevronRight className="h-5 w-5 text-muted" />
        </Card>
      </Link>

      {lists.loading ? <Spinner /> : lists.data!.length === 0 ? (
        <EmptyState title="No lists yet" body="Create a weekly list, a store list, or a private list just for you." action={<Button onClick={() => setCreating(true)}>Create a list</Button>} />
      ) : (
        <div className="flex flex-col gap-2">
          {lists.data!.map((l) => {
            const done = l.total_count - l.open_count;
            return (
              <Link key={l.id} href={`/shop/list/${l.id}`}>
                <Card className="py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate font-semibold">{l.name}{l.visibility === "private" && <Lock className="h-3.5 w-3.5 text-muted" aria-label="Private" />}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Badge>{LIST_KIND_LABEL[l.kind]}</Badge>
                        {l.recurrence && <Badge tone="info">Repeats {l.recurrence}</Badge>}
                        {l.is_sample && <Badge tone="warn">Sample</Badge>}
                        {l.archived_at && <Badge>Archived</Badge>}
                        <span className="text-sm text-muted">{l.open_count} to buy · {done} done</span>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted" />
                  </div>
                  {l.total_count > 0 && (
                    <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand" style={{ width: `${(done / l.total_count) * 100}%` }} /></div>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      <button type="button" onClick={() => setShowArchived((v) => !v)} className="mx-auto mt-4 flex items-center gap-1.5 text-sm font-medium text-muted">
        <Archive className="h-4 w-4" /> {showArchived ? "Hide archived lists" : "Show archived lists"}
      </button>

      <Sheet open={creating} onClose={() => setCreating(false)} title="New list"
        footer={<Button block size="lg" onClick={create} loading={busy} disabled={!form.name.trim()}>Create list</Button>}>
        <div className="flex flex-col gap-4">
          <Field label="Name">{(id) => <Input id={id} autoFocus value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Week of Dec 15" maxLength={80} />}</Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              {(id) => (
                <Select id={id} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                  {Object.entries(LIST_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </Select>
              )}
            </Field>
            <Field label="Who can see it">
              {(id) => (
                <Select id={id} value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                  <option value="household">Household</option><option value="private">Only me</option>
                </Select>
              )}
            </Field>
          </div>
          <Field label="Store (optional)">
            {(id) => (
              <Select id={id} value={form.store_id} onChange={(e) => setForm({ ...form, store_id: e.target.value })}>
                <option value="">Any store</option>
                {(stores.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Trip budget ($)">{(id) => <Input id={id} type="number" min={0} inputMode="decimal" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />}</Field>
            <Field label="Repeats">
              {(id) => (
                <Select id={id} value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })}>
                  <option value="">Doesn&apos;t repeat</option><option value="weekly">Weekly</option><option value="biweekly">Every 2 weeks</option><option value="monthly">Monthly</option>
                </Select>
              )}
            </Field>
          </div>
          <ErrorNote>{error}</ErrorNote>
        </div>
      </Sheet>
    </div>
  );
}
