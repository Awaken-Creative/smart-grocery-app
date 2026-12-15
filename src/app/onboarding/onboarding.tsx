"use client";

import { ArrowLeft } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/components/app-context";
import { Logo } from "@/components/logo";
import { emptyPrefs, loadPrefs, savePrefs, type PrefsModel } from "@/components/prefs/model";
import { AboutSection, FoodSection, GoalsSection, KitchenSection, RoutineSection } from "@/components/prefs/sections";
import { Button, Chip, ErrorNote, Field, Input, Select, Spinner } from "@/components/ui";
import { cn } from "@/lib/cn";
import { KNOWN_CHAINS } from "@/lib/labels";
import { supabase } from "@/lib/supabase/client";

const STEPS = ["Household", "About you", "Budget and stores", "Food", "Goals and routines", "Kitchen"] as const;

export function Onboarding() {
  const router = useRouter();
  const params = useSearchParams();
  const { session, loading } = useSession();
  const [step, setStep] = useState(0);
  const [prefs, setPrefs] = useState<PrefsModel>(emptyPrefs);
  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(true);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 0 state
  const [hhName, setHhName] = useState("");
  const [taxRate, setTaxRate] = useState("");
  const [invite, setInvite] = useState("");
  // Step 2 state
  const [budget, setBudget] = useState("");
  const [period, setPeriod] = useState("weekly");
  const [chains, setChains] = useState<string[]>([]);
  const [customStore, setCustomStore] = useState("");

  useEffect(() => {
    if (loading) return;
    if (!session) { router.replace("/login?next=/onboarding"); return; }
    (async () => {
      const sb = supabase();
      const [p, m] = await Promise.all([
        loadPrefs(session.user.id),
        sb.from("household_members").select("household_id, role").eq("user_id", session.user.id).limit(1),
      ]);
      setPrefs(p);
      const membership = m.data?.[0];
      if (membership) {
        setHouseholdId(membership.household_id);
        setIsAdmin(membership.role !== "member");
        setStep(1);
      }
      setReady(true);
    })().catch((e) => setError(String(e)));
  }, [session, loading, router]);

  if (!ready || !session) return <Spinner />;
  const userId = session.user.id;
  const patch = (p: Partial<PrefsModel>) => setPrefs((v) => ({ ...v, ...p }));

  async function next() {
    setBusy(true); setError(null);
    const sb = supabase();
    try {
      if (step === 0) {
        if (invite.trim()) {
          const token = invite.trim().split("/").pop()!;
          router.push(`/invite/${encodeURIComponent(token)}`);
          return;
        }
        const { data, error } = await sb.rpc("create_household", { p_name: hhName.trim() || "Our household", p_tax_rate: Number(taxRate) || 0 });
        if (error) throw error;
        setHouseholdId(data as string);
      }
      if (step === 2 && householdId) {
        if (isAdmin && Number(budget) > 0) {
          const today = new Date();
          const { error } = await sb.from("budgets").insert({ household_id: householdId, name: "Groceries", period, amount: Number(budget), anchor_date: today.toISOString().slice(0, 10) });
          if (error) throw error;
        }
        const names = [...chains, ...(customStore.trim() ? [customStore.trim()] : [])];
        for (const name of names) {
          const { data: store, error } = await sb.from("stores")
            .insert({ household_id: householdId, name, chain: KNOWN_CHAINS.includes(name) ? name : null, zip_code: prefs.zip_code || null, created_by: userId })
            .select("id").single();
          if (error) throw error;
          await sb.from("favorite_stores").insert({ household_id: householdId, store_id: store.id, added_by: userId });
        }
      }
      if (step >= 1) await savePrefs(userId, prefs);
      if (step === STEPS.length - 1) {
        await sb.from("profiles").update({ onboarded_at: new Date().toISOString() }).eq("id", userId);
        const dest = params.get("next");
        router.replace(dest && dest.startsWith("/") && !dest.startsWith("//") ? dest : "/home");
        return;
      }
      setStep((s) => s + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pb-8 pt-[max(env(safe-area-inset-top),20px)]">
      <div className="flex items-center justify-between">
        <Logo />
        <span className="text-sm text-muted">{step + 1} of {STEPS.length}</span>
      </div>
      <div className="mt-4 flex gap-1.5" aria-hidden>
        {STEPS.map((s, i) => <span key={s} className={cn("h-1.5 flex-1 rounded-full", i <= step ? "bg-brand" : "bg-line")} />)}
      </div>
      <h1 className="mt-6 text-[28px] font-bold leading-tight tracking-tight">{STEPS[step]}</h1>
      <p className="mb-5 mt-1 text-muted">
        {["Create a household to share lists, recipes and budgets, or join one you were invited to.",
          "A few basics so Cartwise can find stores near you.",
          "Set a grocery budget and the stores you use. You can change these any time.",
          "Your preferences shape recipe and meal suggestions.",
          "Optional targets and routines. Nutrition goals stay private unless you share them.",
          "What you can cook with, at home and at work."][step]}
      </p>

      <div className="flex-1">
        {step === 0 && (
          <div className="flex flex-col gap-4">
            <Field label="Household name">{(id) => <Input id={id} placeholder="e.g. The Culvers" value={hhName} onChange={(e) => setHhName(e.target.value)} maxLength={80} />}</Field>
            <Field label="Sales tax rate (%)" hint="Used for taxable items in shopping mode. Groceries are often exempt; you can mark items as taxable.">
              {(id) => <Input id={id} type="number" step="0.001" min={0} max={30} inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} placeholder="0" />}
            </Field>
            <div className="my-2 flex items-center gap-3 text-sm text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
            <Field label="Have an invite link?" hint="Paste it here to join an existing household.">
              {(id) => <Input id={id} value={invite} onChange={(e) => setInvite(e.target.value)} placeholder="https://…/invite/…" />}
            </Field>
          </div>
        )}
        {step === 1 && <AboutSection value={prefs} onChange={patch} />}
        {step === 2 && (
          <div className="flex flex-col gap-5">
            {isAdmin ? (
              <div className="grid grid-cols-[1fr_auto] gap-3">
                <Field label="Grocery budget ($)">{(id) => <Input id={id} type="number" min={0} inputMode="decimal" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="150" />}</Field>
                <Field label="Per">
                  {(id) => (
                    <Select id={id} value={period} onChange={(e) => setPeriod(e.target.value)} className="w-36">
                      <option value="weekly">Week</option><option value="biweekly">Two weeks</option><option value="monthly">Month</option>
                    </Select>
                  )}
                </Field>
              </div>
            ) : (
              <p className="rounded-2xl bg-surface-2 p-3 text-sm text-muted">Your household&apos;s owner or an admin sets the shared budget.</p>
            )}
            <div>
              <p className="mb-2 px-1 text-sm font-medium">Stores you shop at</p>
              <div className="flex flex-wrap gap-2">
                {KNOWN_CHAINS.map((c) => <Chip key={c} selected={chains.includes(c)} onClick={() => setChains((v) => v.includes(c) ? v.filter((x) => x !== c) : [...v, c])}>{c}</Chip>)}
              </div>
            </div>
            <Field label="Another store" hint="Local or independent stores. You can add addresses later.">
              {(id) => <Input id={id} value={customStore} onChange={(e) => setCustomStore(e.target.value)} maxLength={120} />}
            </Field>
          </div>
        )}
        {step === 3 && <FoodSection value={prefs} onChange={patch} />}
        {step === 4 && <div className="flex flex-col gap-6"><GoalsSection value={prefs} onChange={patch} /><RoutineSection value={prefs} onChange={patch} /></div>}
        {step === 5 && <KitchenSection value={prefs} onChange={patch} />}
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <ErrorNote>{error}</ErrorNote>
        <Button size="lg" block onClick={next} loading={busy} disabled={step === 0 && !hhName.trim() && !invite.trim()}>
          {step === 0 && invite.trim() ? "Join household" : step === STEPS.length - 1 ? "Finish" : "Continue"}
        </Button>
        <div className="flex justify-between">
          {step > 1 ? (
            <button type="button" className="flex items-center gap-1 text-sm font-medium text-muted" onClick={() => setStep((s) => s - 1)}>
              <ArrowLeft className="h-4 w-4" /> Back
            </button>
          ) : <span />}
          {step >= 1 && step < STEPS.length - 1 && (
            <button type="button" className="text-sm font-medium text-muted" onClick={() => setStep((s) => s + 1)}>Skip for now</button>
          )}
        </div>
      </div>
    </main>
  );
}
