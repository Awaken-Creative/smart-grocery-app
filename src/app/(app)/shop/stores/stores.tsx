"use client";

import { ArrowLeft, MapPin, Navigation, Pencil, Plus, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Badge, Button, Card, EmptyState, ErrorNote, Field, Input, PageHeader, Select, Sheet, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { must, useLive } from "@/lib/data/use-live";
import { KNOWN_CHAINS } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";
import type { Store } from "@/lib/types";

type Fav = { id: string; store_id: string; label: string | null; location_kind: string | null; is_primary: boolean };

function directionsUrl(s: Store) {
  const q = [s.name, s.address, s.city, s.state, s.zip_code].filter(Boolean).join(", ");
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}

export function StoresPage() {
  const { household, userId } = useApp();
  const toast = useToast();
  const router = useRouter();
  const data = useLive(async () => {
    const sb = supabase();
    const [stores, favs] = await Promise.all([
      sb.from("stores").select("*").eq("household_id", household.id).order("name"),
      sb.from("favorite_stores").select("id, store_id, label, location_kind, is_primary").eq("household_id", household.id),
    ]);
    return { stores: must(stores) as Store[], favs: must(favs) as Fav[] };
  }, [household.id]);
  const [editing, setEditing] = useState<Partial<Store> | null>(null);

  async function toggleFav(s: Store, fav: Fav | undefined) {
    const sb = supabase();
    const { error } = fav
      ? await sb.from("favorite_stores").delete().eq("id", fav.id)
      : await sb.from("favorite_stores").insert({ household_id: household.id, store_id: s.id, added_by: userId });
    if (error) toast(error.message); else data.reload();
  }

  const favOf = (id: string) => data.data?.favs.find((f) => f.store_id === id);
  const sorted = [...(data.data?.stores ?? [])].sort((a, b) => Number(!!favOf(b.id)) - Number(!!favOf(a.id)));

  return (
    <div>
      <PageHeader title="Stores" subtitle="Where your household shops"
        back={<Button variant="ghost" size="icon" aria-label="Back" onClick={() => router.back()}><ArrowLeft className="h-5 w-5" /></Button>}
        action={<Button size="sm" onClick={() => setEditing({})}><Plus className="h-4 w-4" /> Add store</Button>} />
      {data.error && <ErrorNote>{data.error}</ErrorNote>}
      {data.loading ? <Spinner /> : sorted.length === 0 ? (
        <EmptyState title="No stores yet" body="Add the stores you shop at, so lists and trips can be tied to a store." action={<Button onClick={() => setEditing({})}>Add a store</Button>} />
      ) : (
        <div className="flex flex-col gap-2">
          {sorted.map((s) => {
            const fav = favOf(s.id);
            return (
              <Card key={s.id} className="flex items-center gap-3 py-3">
                <button type="button" onClick={() => toggleFav(s, fav)} aria-pressed={!!fav} aria-label={fav ? `Unfavorite ${s.name}` : `Favorite ${s.name}`} className="p-1">
                  <Star className={cn("h-5 w-5", fav ? "fill-warn text-warn" : "text-muted")} />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{s.name} {s.is_sample && <Badge>Sample</Badge>}</p>
                  <p className="truncate text-sm text-muted">{[s.address, s.city, s.state, s.zip_code].filter(Boolean).join(", ") || s.chain || "No address"}</p>
                </div>
                {(s.address || s.city || s.zip_code) && (
                  <a href={directionsUrl(s)} target="_blank" rel="noopener noreferrer" aria-label={`Directions to ${s.name}`}>
                    <Button variant="soft" size="icon" tabIndex={-1}><Navigation className="h-4 w-4" /></Button>
                  </a>
                )}
                <Button variant="ghost" size="icon" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><Pencil className="h-4 w-4" /></Button>
              </Card>
            );
          })}
        </div>
      )}
      <p className="mt-4 flex items-start gap-2 text-xs text-muted"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Stores are added by hand. Cartwise doesn&apos;t read your location. Directions open in Google Maps.</p>
      <StoreSheet store={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); data.reload(); }} />
    </div>
  );
}

function StoreSheet({ store, onClose, onSaved }: { store: Partial<Store> | null; onClose: () => void; onSaved: () => void }) {
  const { household, userId } = useApp();
  const [form, setForm] = useState<Partial<Store>>({});
  const [shown, setShown] = useState<Partial<Store> | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (store !== shown) { setShown(store); if (store) { setForm({ ...store }); setError(null); setConfirmDelete(false); } }
  const set = (p: Partial<Store>) => setForm((f) => ({ ...f, ...p }));
  const t = (v: string | null | undefined) => v?.trim() || null;

  async function save() {
    if (!form.name?.trim()) { setError("Give the store a name."); return; }
    setBusy(true); setError(null);
    const row = { name: form.name.trim(), chain: t(form.chain), address: t(form.address), city: t(form.city), state: t(form.state), zip_code: t(form.zip_code), provider: "manual" };
    const sb = supabase();
    const { error: e } = form.id ? await sb.from("stores").update(row).eq("id", form.id) : await sb.from("stores").insert({ ...row, household_id: household.id, created_by: userId });
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  async function remove() {
    setBusy(true);
    const { error: e } = await supabase().from("stores").delete().eq("id", form.id!);
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  return (
    <Sheet open={store != null} onClose={onClose} title={form.id ? "Edit store" : "Add store"}
      footer={confirmDelete
        ? <div className="flex gap-2"><Button variant="secondary" block onClick={() => setConfirmDelete(false)}>Keep</Button><Button variant="danger" block loading={busy} onClick={remove}>Remove store</Button></div>
        : <div className="flex gap-2">{form.id && <Button variant="danger" onClick={() => setConfirmDelete(true)}>Remove</Button>}<Button block onClick={save} loading={busy}>Save</Button></div>}>
      <div className="flex flex-col gap-3">
        {confirmDelete && <p className="rounded-2xl bg-danger-soft p-3 text-sm text-danger">Lists and past trips at this store keep their items; they just won&apos;t show a store.</p>}
        <Field label="Store name">{(id) => <Input id={id} value={form.name ?? ""} onChange={(e) => set({ name: e.target.value })} placeholder="Fred Meyer – Downtown" />}</Field>
        <Field label="Chain (optional)">{(id) => (
          <Select id={id} value={form.chain ?? ""} onChange={(e) => set({ chain: e.target.value || null })}>
            <option value="">Independent or other</option>
            {KNOWN_CHAINS.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        )}</Field>
        <Field label="Street address">{(id) => <Input id={id} value={form.address ?? ""} onChange={(e) => set({ address: e.target.value })} autoComplete="street-address" />}</Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="City">{(id) => <Input id={id} value={form.city ?? ""} onChange={(e) => set({ city: e.target.value })} />}</Field>
          <Field label="State">{(id) => <Input id={id} value={form.state ?? ""} onChange={(e) => set({ state: e.target.value })} maxLength={2} />}</Field>
          <Field label="ZIP">{(id) => <Input id={id} inputMode="numeric" value={form.zip_code ?? ""} onChange={(e) => set({ zip_code: e.target.value })} maxLength={10} />}</Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}
