"use client";

import { Pencil, Plus, Receipt, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "@/components/app-context";
import { useToast } from "@/components/toast";
import { Button, Card, EmptyState, ErrorNote, Field, Input, PageHeader, SectionTitle, Select, Sheet, Spinner, Switch } from "@/components/ui";
import { budgetStatus, currentPeriod, formatMoney, parseMoney } from "@/lib/calc";
import { cn } from "@/lib/cn";
import { isoDate } from "@/lib/data/meals";
import { must, useLive } from "@/lib/data/use-live";
import { supabase } from "@/lib/supabase/client";
import type { Budget, BudgetPeriod, Transaction } from "@/lib/types";

const PERIOD_LABEL: Record<BudgetPeriod, string> = { trip: "Per trip", weekly: "Weekly", biweekly: "Every two weeks", monthly: "Monthly" };

function parseDate(d: string) { const [y, m, day] = d.split("-").map(Number); return new Date(y, m - 1, day); }

export function BudgetPage() {
  const { household, userId, role, memberName } = useApp();
  const toast = useToast();
  const isAdmin = role === "owner" || role === "admin";
  const budgets = useLive(async () => must(await supabase().from("budgets").select("*").eq("household_id", household.id).eq("active", true).order("created_at")) as Budget[], [household.id]);
  const since = useMemo(() => { const d = new Date(); d.setDate(d.getDate() - 90); return d.toISOString(); }, []);
  const txs = useLive(async () => must(await supabase().from("transactions").select("*, store:stores(name)").eq("household_id", household.id)
    .gte("occurred_at", since).order("occurred_at", { ascending: false })) as (Transaction & { store: { name: string } | null })[],
  [household.id, since]);
  const [editing, setEditing] = useState<Partial<Budget> | null>(null);
  const [logging, setLogging] = useState(false);

  function spentFor(b: Budget) {
    if (b.period === "trip") return null;
    const w = currentPeriod(b.period, parseDate(b.anchor_date));
    const rows = (txs.data ?? []).filter((t) => {
      const at = new Date(t.occurred_at);
      if (at < w.start || at >= w.end) return false;
      return b.owner_id ? t.user_id === b.owner_id : !t.is_personal;
    });
    return { window: w, ...budgetStatus(Number(b.amount), rows.reduce((s, t) => s + Math.round(Number(t.amount) * 100), 0) / 100) };
  }

  async function deleteTx(id: string) {
    const { error } = await supabase().from("transactions").delete().eq("id", id);
    if (error) toast(error.message); else { toast("Removed"); txs.reload(); }
  }

  return (
    <div className="pb-6">
      <PageHeader title="Budget" subtitle="Spending from finished trips and purchases you log"
        action={<Button size="sm" onClick={() => setEditing({ period: "weekly", owner_id: isAdmin ? null : userId, anchor_date: isoDate(new Date()), name: "Groceries" })}><Plus className="h-4 w-4" /> Budget</Button>} />

      {budgets.error && <ErrorNote>{budgets.error}</ErrorNote>}
      {budgets.loading || txs.loading ? <Spinner /> : (budgets.data ?? []).length === 0 ? (
        <EmptyState title="No budget yet" body="Set a weekly or monthly grocery budget to see how much is left as you shop."
          action={<Button onClick={() => setEditing({ period: "weekly", owner_id: isAdmin ? null : userId, anchor_date: isoDate(new Date()), name: "Groceries" })}>Set a budget</Button>} />
      ) : (
        <div className="flex flex-col gap-3">
          {budgets.data!.map((b) => {
            const st = spentFor(b);
            const canEdit = b.owner_id ? b.owner_id === userId : isAdmin;
            return (
              <Card key={b.id} className={cn(st?.over ? "bg-danger-soft" : "bg-gradient-to-br from-brand-soft to-surface")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{b.name}</p>
                    <p className="text-xs text-muted">{PERIOD_LABEL[b.period]} · {b.owner_id ? "Personal" : "Shared"}</p>
                  </div>
                  {canEdit && <Button size="icon" variant="ghost" aria-label={`Edit ${b.name}`} onClick={() => setEditing(b)}><Pencil className="h-4 w-4" /></Button>}
                </div>
                {st ? (
                  <>
                    <p className="mt-2 text-3xl font-bold tabular">{formatMoney(Math.abs(st.remaining))}<span className="ml-1 text-base font-medium text-muted">{st.over ? "over" : "left"}</span></p>
                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(st.ratio * 100))}>
                      <div className={cn("h-full rounded-full", st.over ? "bg-danger" : st.ratio > 0.85 ? "bg-warn" : "bg-brand")} style={{ width: `${Math.min(100, st.ratio * 100)}%` }} />
                    </div>
                    <p className="mt-1.5 text-sm text-muted">{formatMoney(st.spent)} of {formatMoney(st.amount)} · {st.window.start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} – {new Date(st.window.end.getTime() - 1).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</p>
                  </>
                ) : <p className="mt-2 text-sm text-muted">{formatMoney(Number(b.amount))} per trip. Used as the default trip budget in shopping mode.</p>}
              </Card>
            );
          })}
        </div>
      )}

      <SectionTitle action={<Button size="sm" variant="soft" onClick={() => setLogging(true)}><Plus className="h-4 w-4" /> Log a purchase</Button>}>Last 90 days</SectionTitle>
      {(txs.data ?? []).length === 0 ? <p className="text-sm text-muted">No spending yet. Finishing a shopping trip records it here automatically.</p> : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {txs.data!.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-muted"><Receipt className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.store?.name ?? t.note ?? (t.source === "shopping_session" ? "Shopping trip" : "Purchase")}</p>
                  <p className="text-xs text-muted">{new Date(t.occurred_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {memberName(t.user_id)}{t.is_personal ? " · personal" : ""}</p>
                </div>
                <span className="tabular font-semibold">{formatMoney(Number(t.amount))}</span>
                {t.user_id === userId && t.source === "manual" && <Button size="icon" variant="ghost" aria-label="Remove purchase" onClick={() => deleteTx(t.id)}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <BudgetSheet budget={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); budgets.reload(); }} isAdmin={isAdmin} />
      <LogSheet open={logging} onClose={() => setLogging(false)} onSaved={() => { setLogging(false); txs.reload(); }} />
    </div>
  );
}

function BudgetSheet({ budget, onClose, onSaved, isAdmin }: { budget: Partial<Budget> | null; onClose: () => void; onSaved: () => void; isAdmin: boolean }) {
  const { household, userId } = useApp();
  const [form, setForm] = useState<Partial<Budget> & { amountText?: string }>({});
  const [shown, setShown] = useState<Partial<Budget> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (budget !== shown) { setShown(budget); if (budget) { setForm({ ...budget, amountText: budget.amount != null ? String(budget.amount) : "" }); setError(null); } }
  const set = (p: Partial<typeof form>) => setForm((f) => ({ ...f, ...p }));

  async function save() {
    const amount = parseMoney(form.amountText ?? "");
    if (amount == null || amount < 0) { setError("Enter an amount, like 150."); return; }
    setBusy(true); setError(null);
    const row = { name: form.name?.trim() || "Groceries", period: form.period ?? "weekly", amount, anchor_date: form.anchor_date ?? isoDate(new Date()), owner_id: form.owner_id ?? null };
    const sb = supabase();
    const { error: e } = form.id ? await sb.from("budgets").update(row).eq("id", form.id) : await sb.from("budgets").insert({ ...row, household_id: household.id });
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  async function archive() {
    setBusy(true);
    const { error: e } = await supabase().from("budgets").update({ active: false }).eq("id", form.id!);
    setBusy(false);
    if (e) { setError(e.message); return; }
    onSaved();
  }

  return (
    <Sheet open={budget != null} onClose={onClose} title={form.id ? "Edit budget" : "New budget"}
      footer={<div className="flex gap-2">{form.id && <Button variant="danger" onClick={archive} disabled={busy}>Stop budget</Button>}<Button block onClick={save} loading={busy}>Save</Button></div>}>
      <div className="flex flex-col gap-3">
        <Field label="Name">{(id) => <Input id={id} value={form.name ?? ""} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <Field label="Amount ($)">{(id) => <Input id={id} inputMode="decimal" value={form.amountText ?? ""} onChange={(e) => set({ amountText: e.target.value })} placeholder="150" />}</Field>
        <Field label="Resets">{(id) => (
          <Select id={id} value={form.period ?? "weekly"} onChange={(e) => set({ period: e.target.value as BudgetPeriod })}>
            {Object.entries(PERIOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        )}</Field>
        {form.period !== "trip" && <Field label="Period starts on" hint="Weekly budgets reset on this weekday; monthly on this day of the month.">{(id) => <Input id={id} type="date" value={form.anchor_date ?? ""} onChange={(e) => set({ anchor_date: e.target.value })} />}</Field>}
        {!form.id && isAdmin && <Switch checked={form.owner_id == null} onChange={(v) => set({ owner_id: v ? null : userId })} label="Shared with the household" description="Off makes it a personal budget only you see." />}
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}

function LogSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { household, userId } = useApp();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => isoDate(new Date()));
  const [personal, setPersonal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const value = parseMoney(amount);
    if (value == null || value < 0) { setError("Enter what you spent, like 42.18."); return; }
    setBusy(true); setError(null);
    const [y, m, d] = date.split("-").map(Number);
    const { error: e } = await supabase().from("transactions").insert({ household_id: household.id, user_id: userId, amount: value, note: note.trim() || null, is_personal: personal, occurred_at: new Date(y, m - 1, d, 12).toISOString(), source: "manual" });
    setBusy(false);
    if (e) { setError(e.message); return; }
    setAmount(""); setNote(""); setPersonal(false);
    onSaved();
  }

  return (
    <Sheet open={open} onClose={onClose} title="Log a purchase" footer={<Button block onClick={save} loading={busy}>Save</Button>}>
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">For groceries bought without shopping mode. Receipt scanning comes in a later update.</p>
        <Field label="Total paid ($)">{(id) => <Input id={id} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="42.18" />}</Field>
        <Field label="Where or what">{(id) => <Input id={id} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Costco run" />}</Field>
        <Field label="Date">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        <Switch checked={personal} onChange={setPersonal} label="Personal purchase" description="Counts toward your personal budget, not the shared one." />
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
    </Sheet>
  );
}
