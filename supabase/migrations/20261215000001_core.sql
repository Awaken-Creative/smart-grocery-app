-- Smart Grocery: core schema (Phase 1)
-- Households, members, invitations, profiles and preferences, with
-- membership-based row-level security.

-- Tokens use gen_random_uuid() (core Postgres), so no extension is needed.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.household_role as enum ('owner', 'admin', 'member');
create type public.visibility as enum ('private', 'household');
create type public.restriction_kind as enum ('allergy', 'intolerance', 'dislike', 'favorite', 'diet');
create type public.equipment_location as enum ('home', 'work');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.role_rank(r public.household_role) returns int
language sql immutable as $$
  select case r when 'owner' then 3 when 'admin' then 2 else 1 end
$$;

-- ---------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 80),
  avatar_url text,
  active_household_id uuid,
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Households
-- ---------------------------------------------------------------------------
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  image_url text,
  default_tax_rate numeric(6,3) not null default 0 check (default_tax_rate >= 0 and default_tax_rate < 100),
  currency text not null default 'USD',
  zip_code text,
  created_by uuid references auth.users (id) on delete set null,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger households_updated_at before update on public.households
  for each row execute function public.set_updated_at();

alter table public.profiles
  add constraint profiles_active_household_fk foreign key (active_household_id)
  references public.households (id) on delete set null;

create table public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.household_role not null default 'member',
  share_nutrition_goals boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index household_members_user_idx on public.household_members (user_id);

-- Membership checks. SECURITY DEFINER so policies on household_members
-- itself do not recurse.
create or replace function public.is_household_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  )
$$;

create or replace function public.has_household_role(hid uuid, min_role public.household_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
      and public.role_rank(role) >= public.role_rank(min_role)
  )
$$;

-- True when both users share at least one household.
create or replace function public.shares_household_with(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members a
    join public.household_members b on a.household_id = b.household_id
    where a.user_id = auth.uid() and b.user_id = other
  )
$$;

create table public.household_invitations (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email text check (email is null or email = lower(email)),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  role public.household_role not null default 'member' check (role <> 'owner'),
  invited_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index household_invitations_household_idx on public.household_invitations (household_id);

create table public.household_activity (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  summary text not null,
  created_at timestamptz not null default now()
);
create index household_activity_household_idx on public.household_activity (household_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Personal preferences
-- ---------------------------------------------------------------------------
create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  zip_code text check (zip_code is null or zip_code ~ '^[0-9]{5}$'),
  household_size int check (household_size is null or household_size between 1 and 30),
  shopping_frequency text check (shopping_frequency is null or shopping_frequency in ('few_times_week','weekly','biweekly','monthly')),
  diet_tags text[] not null default '{}',
  goal_tags text[] not null default '{}',
  breakfast_routine text,
  lunch_routine text,
  dinner_routine text,
  preferred_snacks text,
  meal_prep_habits text,
  cooking_experience text check (cooking_experience is null or cooking_experience in ('beginner','comfortable','experienced')),
  prep_time_minutes int check (prep_time_minutes is null or prep_time_minutes between 0 and 600),
  preferred_meal_size text check (preferred_meal_size is null or preferred_meal_size in ('small','medium','large')),
  convenience_vs_cost int check (convenience_vs_cost is null or convenience_vs_cost between 1 and 5),
  theme text not null default 'system' check (theme in ('system','light','dark')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger user_preferences_updated_at before update on public.user_preferences
  for each row execute function public.set_updated_at();

create table public.food_restrictions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.restriction_kind not null,
  label text not null check (char_length(label) between 1 and 80),
  notes text,
  created_at timestamptz not null default now(),
  unique (user_id, kind, label)
);
create index food_restrictions_user_idx on public.food_restrictions (user_id);

create table public.nutrition_goals (
  user_id uuid primary key references auth.users (id) on delete cascade,
  calories int check (calories is null or calories between 500 and 10000),
  protein_g int check (protein_g is null or protein_g between 0 and 1000),
  carbs_g int check (carbs_g is null or carbs_g between 0 and 2000),
  fat_g int check (fat_g is null or fat_g between 0 and 1000),
  fiber_g int check (fiber_g is null or fiber_g between 0 and 300),
  objective text,
  share_with_household boolean not null default false,
  updated_at timestamptz not null default now()
);
create trigger nutrition_goals_updated_at before update on public.nutrition_goals
  for each row execute function public.set_updated_at();

create table public.cooking_equipment (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  location public.equipment_location not null default 'home',
  name text not null check (char_length(name) between 1 and 60),
  unique (user_id, location, name)
);

-- New-user trigger (after user_preferences exists).
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Household RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_household(p_name text, p_tax_rate numeric default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.households (name, default_tax_rate, created_by)
  values (trim(p_name), coalesce(p_tax_rate, 0), auth.uid()) returning id into hid;
  insert into public.household_members (household_id, user_id, role) values (hid, auth.uid(), 'owner');
  insert into public.grocery_categories (household_id, name, sort_order, is_default)
  select hid, c.name, c.ord, true from unnest(array[
    'Produce','Meat and protein','Dairy and refrigerated','Breakfast','Frozen foods','Pantry',
    'Snacks','Sauces and condiments','Beverages','Household supplies','Personal care','Other'
  ]) with ordinality as c(name, ord);
  update public.profiles set active_household_id = hid where id = auth.uid() and active_household_id is null;
  insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
  values (hid, auth.uid(), 'created', 'household', hid, 'created the household');
  return hid;
end $$;

-- Public info about an invitation, for the accept screen.
create or replace function public.get_invitation(p_token text)
returns table (household_name text, role public.household_role, email text, expired boolean, used boolean)
language sql stable security definer set search_path = public as $$
  select h.name, i.role, i.email, i.expires_at < now(), (i.accepted_at is not null or i.revoked_at is not null)
  from public.household_invitations i join public.households h on h.id = i.household_id
  where i.token = p_token
$$;

create or replace function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare inv public.household_invitations; uemail text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into inv from public.household_invitations where token = p_token for update;
  if not found then raise exception 'invitation not found' using errcode = 'P0002'; end if;
  if inv.revoked_at is not null or inv.accepted_at is not null then raise exception 'invitation already used'; end if;
  if inv.expires_at < now() then raise exception 'invitation expired'; end if;
  select lower(email) into uemail from auth.users where id = auth.uid();
  if inv.email is not null and inv.email <> coalesce(uemail, '') then
    raise exception 'this invitation was sent to a different email address';
  end if;
  insert into public.household_members (household_id, user_id, role)
  values (inv.household_id, auth.uid(), inv.role) on conflict do nothing;
  update public.household_invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  update public.profiles set active_household_id = inv.household_id where id = auth.uid();
  insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
  values (inv.household_id, auth.uid(), 'joined', 'household', inv.household_id, 'joined the household');
  return inv.household_id;
end $$;

-- Guard: a household always keeps at least one owner, and only owners can
-- grant or remove the owner role.
create or replace function public.guard_household_members() returns trigger
language plpgsql security definer set search_path = public as $$
declare owners int; acting_role public.household_role; hid uuid;
begin
  hid := coalesce(new.household_id, old.household_id);
  -- Cascade deletes from households (or service role) skip the checks.
  if auth.uid() is null or not exists (select 1 from public.households where id = hid) then
    return coalesce(new, old);
  end if;
  select role into acting_role from public.household_members where household_id = hid and user_id = auth.uid();
  if tg_op = 'UPDATE' then
    if new.household_id <> old.household_id or new.user_id <> old.user_id then
      raise exception 'membership keys cannot change';
    end if;
    if new.role is distinct from old.role and public.role_rank(coalesce(acting_role, 'member')) < 2 then
      raise exception 'only owners and admins can change roles';
    end if;
    if (new.role = 'owner' or old.role = 'owner') and new.role is distinct from old.role and acting_role is distinct from 'owner' then
      raise exception 'only an owner can change the owner role';
    end if;
    if old.role = 'owner' and new.role <> 'owner' then
      select count(*) into owners from public.household_members where household_id = hid and role = 'owner';
      if owners <= 1 then raise exception 'a household needs at least one owner'; end if;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.role = 'owner' then
      select count(*) into owners from public.household_members where household_id = hid and role = 'owner';
      if owners <= 1 then raise exception 'transfer ownership before the last owner leaves'; end if;
      if old.user_id <> auth.uid() and acting_role is distinct from 'owner' then
        raise exception 'only an owner can remove an owner';
      end if;
    end if;
    return old;
  end if;
  return new;
end $$;

create trigger household_members_guard before update or delete on public.household_members
  for each row execute function public.guard_household_members();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invitations enable row level security;
alter table public.household_activity enable row level security;
alter table public.user_preferences enable row level security;
alter table public.food_restrictions enable row level security;
alter table public.nutrition_goals enable row level security;
alter table public.cooking_equipment enable row level security;

create policy "profiles: self or co-member can read" on public.profiles
  for select to authenticated using (id = auth.uid() or public.shares_household_with(id));
create policy "profiles: self can update" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (
    id = auth.uid() and (active_household_id is null or public.is_household_member(active_household_id))
  );

create policy "households: members read" on public.households
  for select to authenticated using (public.is_household_member(id));
create policy "households: admins update" on public.households
  for update to authenticated using (public.has_household_role(id, 'admin')) with check (public.has_household_role(id, 'admin'));
create policy "households: owners delete" on public.households
  for delete to authenticated using (public.has_household_role(id, 'owner'));
-- Inserts go through create_household().

create policy "members: co-members read" on public.household_members
  for select to authenticated using (public.is_household_member(household_id));
create policy "members: admins change roles" on public.household_members
  for update to authenticated using (public.has_household_role(household_id, 'admin'))
  with check (public.has_household_role(household_id, 'admin'));
create policy "members: self updates own sharing" on public.household_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "members: leave or admins remove" on public.household_members
  for delete to authenticated using (user_id = auth.uid() or public.has_household_role(household_id, 'admin'));
-- Inserts go through create_household() and accept_invitation().

create policy "invitations: admins manage" on public.household_invitations
  for all to authenticated using (public.has_household_role(household_id, 'admin'))
  with check (public.has_household_role(household_id, 'admin') and invited_by = auth.uid());

create policy "activity: members read" on public.household_activity
  for select to authenticated using (public.is_household_member(household_id));
create policy "activity: members write own" on public.household_activity
  for insert to authenticated with check (public.is_household_member(household_id) and actor_id = auth.uid());

create policy "preferences: owner only" on public.user_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Allergies, intolerances and diets are visible to co-members so shared meal
-- suggestions stay safe; the UI tells the user this.
create policy "restrictions: owner manages" on public.food_restrictions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "restrictions: co-members read" on public.food_restrictions
  for select to authenticated using (public.shares_household_with(user_id));

create policy "goals: owner manages" on public.nutrition_goals
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "goals: shared with co-members" on public.nutrition_goals
  for select to authenticated using (share_with_household and public.shares_household_with(user_id));

create policy "equipment: owner manages" on public.cooking_equipment
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "equipment: co-members read" on public.cooking_equipment
  for select to authenticated using (public.shares_household_with(user_id));
