-- Smart Grocery: recipes, AI assistant, notifications, realtime (Phase 1)

create type public.recipe_source as enum ('user', 'ai', 'imported', 'sample');
create type public.difficulty as enum ('easy', 'medium', 'hard');
create type public.nutrition_source as enum ('label', 'usda', 'open_food_facts', 'manual', 'estimated');
create type public.ai_action_status as enum ('pending', 'applied', 'dismissed', 'failed');

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  visibility public.visibility not null default 'household',
  title text not null check (char_length(title) between 1 and 140),
  description text,
  image_url text,
  image_is_illustrative boolean not null default false,
  servings numeric(6,2) not null default 1 check (servings > 0),
  prep_minutes int check (prep_minutes is null or prep_minutes between 0 and 1440),
  cook_minutes int check (cook_minutes is null or cook_minutes between 0 and 1440),
  difficulty public.difficulty,
  meal_types text[] not null default '{}',
  appliances text[] not null default '{}',
  dietary_tags text[] not null default '{}',
  allergens text[] not null default '{}',
  storage_instructions text,
  reheating_instructions text,
  substitutions text,
  personal_notes text,
  source public.recipe_source not null default 'user',
  source_url text,
  parent_recipe_id uuid references public.recipes (id) on delete set null,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_household_idx on public.recipes (household_id, updated_at desc);
create trigger recipes_updated_at before update on public.recipes for each row execute function public.set_updated_at();

alter table public.grocery_list_items
  add constraint grocery_list_items_recipe_fk foreign key (recipe_id) references public.recipes (id) on delete set null;

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position int not null default 0,
  name text not null check (char_length(name) between 1 and 160),
  quantity numeric(12,3) check (quantity is null or quantity > 0),
  unit text,
  product_id uuid references public.products (id) on delete set null,
  estimated_cost numeric(10,2) check (estimated_cost is null or estimated_cost >= 0),
  optional boolean not null default false,
  notes text,
  -- Nutrition for the quantity as written; null when unknown.
  calories numeric(8,1),
  protein_g numeric(8,1),
  carbs_g numeric(8,1),
  fat_g numeric(8,1),
  fiber_g numeric(8,1),
  nutrition_source public.nutrition_source
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);

create table public.recipe_instructions (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position int not null default 0,
  body text not null check (char_length(body) between 1 and 2000)
);
create index recipe_instructions_recipe_idx on public.recipe_instructions (recipe_id, position);

create table public.recipe_collections (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  visibility public.visibility not null default 'private',
  created_at timestamptz not null default now()
);
create table public.recipe_collection_items (
  collection_id uuid not null references public.recipe_collections (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  primary key (collection_id, recipe_id)
);
create table public.recipe_favorites (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);
create table public.recipe_ratings (
  user_id uuid not null references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text,
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

create or replace function public.can_read_recipe(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.recipes r where r.id = rid and public.is_household_member(r.household_id)
                 and (r.visibility = 'household' or r.owner_id = auth.uid()))
$$;
create or replace function public.can_edit_recipe(rid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.recipes r where r.id = rid and public.is_household_member(r.household_id)
                 and (r.owner_id = auth.uid() or (r.visibility = 'household' and public.has_household_role(r.household_id, 'admin'))))
$$;

-- Saves a whole recipe (header, ingredients, steps) in one transaction so a
-- half-saved recipe is never visible to the household.
create or replace function public.save_recipe(p_recipe jsonb, p_ingredients jsonb, p_instructions jsonb)
returns uuid language plpgsql security invoker set search_path = public as $$
declare rid uuid := nullif(p_recipe ->> 'id', '')::uuid;
begin
  if rid is null then
    insert into public.recipes (household_id, owner_id, visibility, title, description, image_url, image_is_illustrative,
      servings, prep_minutes, cook_minutes, difficulty, meal_types, appliances, dietary_tags, allergens,
      storage_instructions, reheating_instructions, substitutions, personal_notes, source, source_url, parent_recipe_id)
    values ((p_recipe ->> 'household_id')::uuid, auth.uid(), coalesce((p_recipe ->> 'visibility')::public.visibility, 'household'),
      p_recipe ->> 'title', p_recipe ->> 'description', p_recipe ->> 'image_url', coalesce((p_recipe ->> 'image_is_illustrative')::boolean, false),
      coalesce((p_recipe ->> 'servings')::numeric, 1), (p_recipe ->> 'prep_minutes')::int, (p_recipe ->> 'cook_minutes')::int,
      (p_recipe ->> 'difficulty')::public.difficulty,
      coalesce(array(select jsonb_array_elements_text(p_recipe -> 'meal_types')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_recipe -> 'appliances')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_recipe -> 'dietary_tags')), '{}'),
      coalesce(array(select jsonb_array_elements_text(p_recipe -> 'allergens')), '{}'),
      p_recipe ->> 'storage_instructions', p_recipe ->> 'reheating_instructions', p_recipe ->> 'substitutions', p_recipe ->> 'personal_notes',
      coalesce((p_recipe ->> 'source')::public.recipe_source, 'user'), p_recipe ->> 'source_url', nullif(p_recipe ->> 'parent_recipe_id', '')::uuid)
    returning id into rid;
  else
    update public.recipes set
      visibility = coalesce((p_recipe ->> 'visibility')::public.visibility, visibility),
      title = p_recipe ->> 'title', description = p_recipe ->> 'description', image_url = p_recipe ->> 'image_url',
      image_is_illustrative = coalesce((p_recipe ->> 'image_is_illustrative')::boolean, false),
      servings = coalesce((p_recipe ->> 'servings')::numeric, servings),
      prep_minutes = (p_recipe ->> 'prep_minutes')::int, cook_minutes = (p_recipe ->> 'cook_minutes')::int,
      difficulty = (p_recipe ->> 'difficulty')::public.difficulty,
      meal_types = coalesce(array(select jsonb_array_elements_text(p_recipe -> 'meal_types')), '{}'),
      appliances = coalesce(array(select jsonb_array_elements_text(p_recipe -> 'appliances')), '{}'),
      dietary_tags = coalesce(array(select jsonb_array_elements_text(p_recipe -> 'dietary_tags')), '{}'),
      allergens = coalesce(array(select jsonb_array_elements_text(p_recipe -> 'allergens')), '{}'),
      storage_instructions = p_recipe ->> 'storage_instructions', reheating_instructions = p_recipe ->> 'reheating_instructions',
      substitutions = p_recipe ->> 'substitutions', personal_notes = p_recipe ->> 'personal_notes'
    where id = rid;
    if not found then raise exception 'recipe not found or not editable'; end if;
    delete from public.recipe_ingredients where recipe_id = rid;
    delete from public.recipe_instructions where recipe_id = rid;
  end if;
  insert into public.recipe_ingredients (recipe_id, position, name, quantity, unit, product_id, estimated_cost, optional, notes,
    calories, protein_g, carbs_g, fat_g, fiber_g, nutrition_source)
  select rid, (ord - 1)::int, i ->> 'name', (i ->> 'quantity')::numeric, i ->> 'unit', nullif(i ->> 'product_id', '')::uuid,
    (i ->> 'estimated_cost')::numeric, coalesce((i ->> 'optional')::boolean, false), i ->> 'notes',
    (i ->> 'calories')::numeric, (i ->> 'protein_g')::numeric, (i ->> 'carbs_g')::numeric, (i ->> 'fat_g')::numeric, (i ->> 'fiber_g')::numeric,
    (i ->> 'nutrition_source')::public.nutrition_source
  from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb)) with ordinality as t(i, ord);
  insert into public.recipe_instructions (recipe_id, position, body)
  select rid, (ord - 1)::int, s #>> '{}'
  from jsonb_array_elements(coalesce(p_instructions, '[]'::jsonb)) with ordinality as t(s, ord)
  where length(trim(s #>> '{}')) > 0;
  return rid;
end $$;

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid references public.households (id) on delete cascade,
  category text not null,
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

create table public.notification_preferences (
  user_id uuid not null references auth.users (id) on delete cascade,
  category text not null check (category in ('trip_reminder','budget_warning','list_changes','low_stock','expiring','meal_prep','upcoming_meal','thaw','recurring')),
  enabled boolean not null default true,
  primary key (user_id, category)
);

-- ---------------------------------------------------------------------------
-- AI assistant
-- ---------------------------------------------------------------------------
create table public.ai_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  title text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger ai_conversations_updated_at before update on public.ai_conversations for each row execute function public.set_updated_at();

create table public.ai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  -- Full content blocks as sent to/received from the model.
  content jsonb not null,
  created_at timestamptz not null default now()
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);

-- Changes the assistant proposes. Nothing is written to lists or recipes
-- until the user confirms the action.
create table public.ai_pending_actions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.ai_conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  kind text not null,
  summary text not null,
  payload jsonb not null,
  status public.ai_action_status not null default 'pending',
  result jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index ai_pending_actions_conversation_idx on public.ai_pending_actions (conversation_id, created_at);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_instructions enable row level security;
alter table public.recipe_collections enable row level security;
alter table public.recipe_collection_items enable row level security;
alter table public.recipe_favorites enable row level security;
alter table public.recipe_ratings enable row level security;
alter table public.notifications enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.ai_conversations enable row level security;
alter table public.ai_messages enable row level security;
alter table public.ai_pending_actions enable row level security;

create policy "recipes: read shared or own" on public.recipes
  for select to authenticated using (public.is_household_member(household_id) and (visibility = 'household' or owner_id = auth.uid()));
create policy "recipes: create own" on public.recipes
  for insert to authenticated with check (public.is_household_member(household_id) and owner_id = auth.uid());
create policy "recipes: owner or admin edits" on public.recipes
  for update to authenticated using (public.can_edit_recipe(id)) with check (public.is_household_member(household_id));
create policy "recipes: owner or admin deletes" on public.recipes
  for delete to authenticated using (public.can_edit_recipe(id));

create policy "ingredients: read" on public.recipe_ingredients for select to authenticated using (public.can_read_recipe(recipe_id));
create policy "ingredients: write" on public.recipe_ingredients for all to authenticated using (public.can_edit_recipe(recipe_id)) with check (public.can_edit_recipe(recipe_id));
create policy "instructions: read" on public.recipe_instructions for select to authenticated using (public.can_read_recipe(recipe_id));
create policy "instructions: write" on public.recipe_instructions for all to authenticated using (public.can_edit_recipe(recipe_id)) with check (public.can_edit_recipe(recipe_id));

create policy "collections: read" on public.recipe_collections
  for select to authenticated using (public.is_household_member(household_id) and (visibility = 'household' or owner_id = auth.uid()));
create policy "collections: owner writes" on public.recipe_collections
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_household_member(household_id));
create policy "collection items: via collection" on public.recipe_collection_items
  for all to authenticated
  using (exists (select 1 from public.recipe_collections c where c.id = collection_id and c.owner_id = auth.uid()))
  with check (exists (select 1 from public.recipe_collections c where c.id = collection_id and c.owner_id = auth.uid()) and public.can_read_recipe(recipe_id));

create policy "favorites: own" on public.recipe_favorites
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_read_recipe(recipe_id));
create policy "ratings: read" on public.recipe_ratings for select to authenticated using (public.can_read_recipe(recipe_id));
create policy "ratings: own" on public.recipe_ratings
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_read_recipe(recipe_id));

create policy "notifications: own" on public.notifications
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notification prefs: own" on public.notification_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "ai conversations: own" on public.ai_conversations
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_household_member(household_id));
create policy "ai messages: own" on public.ai_messages
  for all to authenticated
  using (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()))
  with check (exists (select 1 from public.ai_conversations c where c.id = conversation_id and c.user_id = auth.uid()));
create policy "ai actions: own" on public.ai_pending_actions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_household_member(household_id));

-- ---------------------------------------------------------------------------
-- Grants (Supabase exposes tables to these roles through PostgREST)
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.handle_new_user() from authenticated;

-- ---------------------------------------------------------------------------
-- Realtime: members receive changes to shared lists and activity. RLS also
-- filters realtime events, so private lists stay private.
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table
      public.grocery_lists, public.grocery_list_items, public.shopping_sessions, public.household_activity;
  end if;
end $$;
alter table public.grocery_list_items replica identity full;
