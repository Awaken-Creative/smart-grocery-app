"use client";

import { useState } from "react";
import { useApp } from "@/components/app-context";
import { type PrefsModel, loadPrefs, savePrefs } from "@/components/prefs/model";
import { AboutSection, FoodSection, GoalsSection, KitchenSection, RoutineSection } from "@/components/prefs/sections";
import { useToast } from "@/components/toast";
import { Button, Card, ErrorNote, PageHeader, Spinner } from "@/components/ui";
import { useLive } from "@/lib/data/use-live";

const SECTIONS = [
  { key: "about", title: "About you", C: AboutSection },
  { key: "food", title: "Food", C: FoodSection },
  { key: "goals", title: "Goals", C: GoalsSection },
  { key: "routine", title: "Meals and routines", C: RoutineSection },
  { key: "kitchen", title: "Kitchen", C: KitchenSection },
] as const;

export function SettingsPage() {
  const { userId, refresh } = useApp();
  const toast = useToast();
  const loaded = useLive(() => loadPrefs(userId), [userId]);
  const [model, setModel] = useState<PrefsModel | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loaded.data && !model) setModel(loaded.data);

  if (loaded.error) return <ErrorNote>{loaded.error}</ErrorNote>;
  if (!model) return <Spinner />;

  const onChange = (patch: Partial<PrefsModel>) => { setModel((m) => ({ ...m!, ...patch })); setDirty(true); };

  async function save() {
    setBusy(true); setError(null);
    try {
      await savePrefs(userId, model!);
      await refresh();
      setDirty(false);
      toast("Preferences saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <div className="pb-6">
      <PageHeader title="My preferences" subtitle="The assistant uses these to suggest meals that fit you." />
      <div className="flex flex-col gap-4">
        {SECTIONS.map(({ key, title, C }) => (
          <Card key={key}>
            <h2 className="mb-3 text-lg font-bold">{title}</h2>
            <C value={model} onChange={onChange} />
          </Card>
        ))}
        <p className="text-xs text-muted">Allergies, dislikes and equipment are visible to your household so shared meals work for everyone. Nutrition goals stay private unless you choose to share them.</p>
        {error && <ErrorNote>{error}</ErrorNote>}
      </div>
      <div className="pb-safe sticky bottom-20 mt-4 md:bottom-4">
        <Button block size="lg" onClick={save} loading={busy} disabled={!dirty}>{dirty ? "Save changes" : "Saved"}</Button>
      </div>
    </div>
  );
}
