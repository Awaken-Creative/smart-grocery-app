"use client";

import { Plus, X } from "lucide-react";
import { useState } from "react";
import { APPLIANCES, DIET_TAGS } from "@/lib/labels";
import { Chip, Field, Input, Select, Switch, Textarea } from "../ui";
import type { PrefsModel } from "./model";

type Props = { value: PrefsModel; onChange: (patch: Partial<PrefsModel>) => void };

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function TagEditor({ label, values, onChange, placeholder, hint }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder: string; hint?: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...values, v]);
    setDraft("");
  };
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div>
          <div className="flex gap-2">
            <Input id={id} value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} maxLength={80}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
            <button type="button" onClick={add} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-brand-soft text-brand" aria-label={`Add to ${label}`}>
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {values.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {values.map((v) => (
                <span key={v} className="inline-flex items-center gap-1 rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm">
                  {v}
                  <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="rounded-full p-1 text-muted hover:bg-line" aria-label={`Remove ${v}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

export function AboutSection({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Your name">{(id) => <Input id={id} value={value.display_name} onChange={(e) => onChange({ display_name: e.target.value })} maxLength={80} />}</Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="ZIP code" hint="Used to find nearby stores.">
          {(id) => <Input id={id} inputMode="numeric" pattern="[0-9]{5}" maxLength={5} value={value.zip_code} onChange={(e) => onChange({ zip_code: e.target.value.replace(/\D/g, "") })} />}
        </Field>
        <Field label="People you shop for">
          {(id) => <Input id={id} type="number" min={1} max={30} value={value.household_size} onChange={(e) => onChange({ household_size: e.target.value })} />}
        </Field>
      </div>
      <Field label="How often do you shop?">
        {(id) => (
          <Select id={id} value={value.shopping_frequency} onChange={(e) => onChange({ shopping_frequency: e.target.value })}>
            <option value="">Choose…</option>
            <option value="few_times_week">A few times a week</option>
            <option value="weekly">Once a week</option>
            <option value="biweekly">Every two weeks</option>
            <option value="monthly">Once a month</option>
          </Select>
        )}
      </Field>
    </div>
  );
}

export function FoodSection({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-2 px-1 text-sm font-medium">What fits how you like to eat?</p>
        <div className="flex flex-wrap gap-2">
          {DIET_TAGS.map((t) => <Chip key={t} selected={value.diet_tags.includes(t)} onClick={() => onChange({ diet_tags: toggle(value.diet_tags, t) })}>{t}</Chip>)}
        </div>
      </div>
      <TagEditor label="Allergies" values={value.allergies} onChange={(v) => onChange({ allergies: v })} placeholder="e.g. Peanuts"
        hint="Shared with your household so shared meals stay safe." />
      <TagEditor label="Intolerances" values={value.intolerances} onChange={(v) => onChange({ intolerances: v })} placeholder="e.g. Lactose" />
      <TagEditor label="Foods you dislike" values={value.dislikes} onChange={(v) => onChange({ dislikes: v })} placeholder="e.g. Tuna" />
      <TagEditor label="Favorite foods" values={value.favorites} onChange={(v) => onChange({ favorites: v })} placeholder="e.g. Rice cakes" />
    </div>
  );
}

export function GoalsSection({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <Field label="Your goal" hint="In your own words, e.g. build muscle while staying under budget.">
        {(id) => <Input id={id} value={value.objective} onChange={(e) => onChange({ objective: e.target.value })} maxLength={200} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        {([["calories", "Calories / day"], ["protein_g", "Protein (g)"], ["carbs_g", "Carbs (g)"], ["fat_g", "Fat (g)"], ["fiber_g", "Fiber (g)"]] as const).map(([k, label]) => (
          <Field key={k} label={label}>
            {(id) => <Input id={id} type="number" min={0} inputMode="numeric" value={value[k]} onChange={(e) => onChange({ [k]: e.target.value } as Partial<PrefsModel>)} />}
          </Field>
        ))}
      </div>
      <Switch checked={value.share_goals} onChange={(v) => onChange({ share_goals: v })} label="Share my nutrition goals with my household"
        description="Off by default. Your goals stay private unless you turn this on." />
    </div>
  );
}

export function RoutineSection({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-4">
      {([["breakfast_routine", "Typical breakfast", "e.g. Gym before work, no time to cook"], ["lunch_routine", "Typical lunch", "e.g. Eat at my desk, microwave only"],
         ["dinner_routine", "Typical dinner", "e.g. Cook for the family most nights"], ["preferred_snacks", "Snacks you like", "e.g. Protein bars, fruit"],
         ["meal_prep_habits", "Meal prep habits", "e.g. Prep breakfasts on Sunday"]] as const).map(([k, label, ph]) => (
        <Field key={k} label={label}>{(id) => <Textarea id={id} className="min-h-16" placeholder={ph} value={value[k]} onChange={(e) => onChange({ [k]: e.target.value } as Partial<PrefsModel>)} maxLength={500} />}</Field>
      ))}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cooking experience">
          {(id) => (
            <Select id={id} value={value.cooking_experience} onChange={(e) => onChange({ cooking_experience: e.target.value })}>
              <option value="">Choose…</option><option value="beginner">Beginner</option><option value="comfortable">Comfortable</option><option value="experienced">Experienced</option>
            </Select>
          )}
        </Field>
        <Field label="Prep time per meal (min)">
          {(id) => <Input id={id} type="number" min={0} max={600} value={value.prep_time_minutes} onChange={(e) => onChange({ prep_time_minutes: e.target.value })} />}
        </Field>
      </div>
      <Field label="Meal size">
        {(id) => (
          <Select id={id} value={value.preferred_meal_size} onChange={(e) => onChange({ preferred_meal_size: e.target.value })}>
            <option value="">Choose…</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option>
          </Select>
        )}
      </Field>
      <Field label="Convenience or cost?" hint={["Lowest cost", "Mostly cost", "Balanced", "Mostly convenience", "Most convenient"][value.convenience_vs_cost - 1]}>
        {(id) => <input id={id} type="range" min={1} max={5} value={value.convenience_vs_cost} onChange={(e) => onChange({ convenience_vs_cost: Number(e.target.value) })} className="accent-[var(--brand)]" />}
      </Field>
    </div>
  );
}

export function KitchenSection({ value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="mb-2 px-1 text-sm font-medium">At home</p>
        <div className="flex flex-wrap gap-2">
          {APPLIANCES.map((a) => <Chip key={a} selected={value.home_equipment.includes(a)} onClick={() => onChange({ home_equipment: toggle(value.home_equipment, a) })}>{a}</Chip>)}
        </div>
      </div>
      <div>
        <p className="mb-2 px-1 text-sm font-medium">At work</p>
        <div className="flex flex-wrap gap-2">
          {APPLIANCES.map((a) => <Chip key={a} selected={value.work_equipment.includes(a)} onClick={() => onChange({ work_equipment: toggle(value.work_equipment, a) })}>{a}</Chip>)}
        </div>
      </div>
    </div>
  );
}
