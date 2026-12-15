-- Cartwise: weekly meal planning (moved into Phase 1).
-- An entry is one meal on one day. assigned_to lists the members it is for;
-- an empty array means the whole household, so members can have different
-- breakfasts and lunches while sharing dinner.

create type public.meal_slot as enum ('breakfast', 'lunch', 'dinner', 'snack', 'post_workout');
create type public.meal_status as enum ('planned', 'consumed', 'skipped');

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  plan_date date not null,
  slot public.meal_slot not null,
  recipe_id uuid references public.recipes (id) on delete set null,
  title text not null check (char_length(title) between 1 and 140),
  servings numeric(6,2) not null default 1 check (servings > 0),
  assigned_to uuid[] not null default '{}',
  notes text,
  status public.meal_status not null default 'planned',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meal_plan_entries_household_date_idx on public.meal_plan_entries (household_id, plan_date);
create trigger meal_plan_entries_updated_at before update on public.meal_plan_entries
  for each row execute function public.set_updated_at();

create or replace function public.stamp_meal_entry() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.created_by := coalesce(auth.uid(), new.created_by); end if;
  return new;
end $$;
create trigger meal_plan_entries_stamp before insert on public.meal_plan_entries
  for each row execute function public.stamp_meal_entry();

alter table public.meal_plan_entries enable row level security;

create policy "meal plan: members read" on public.meal_plan_entries
  for select to authenticated using (public.is_household_member(household_id));
create policy "meal plan: members write" on public.meal_plan_entries
  for all to authenticated using (public.is_household_member(household_id))
  with check (
    public.is_household_member(household_id)
    and (recipe_id is null or public.can_read_recipe(recipe_id))
  );

grant select, insert, update, delete on public.meal_plan_entries to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.meal_plan_entries;
  end if;
end $$;
