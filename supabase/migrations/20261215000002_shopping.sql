-- Smart Grocery: stores, products, prices, lists, shopping, budgets (Phase 1)

create type public.price_source as enum ('verified_retailer', 'receipt', 'user_entered', 'historical', 'estimated');
create type public.data_source as enum ('manual', 'open_food_facts', 'usda', 'retailer', 'ai_estimate', 'sample');
create type public.list_kind as enum ('weekly', 'monthly', 'store', 'household', 'personal', 'recurring', 'recipe', 'custom');
create type public.item_status as enum ('open', 'purchased', 'skipped');
create type public.session_status as enum ('active', 'completed', 'abandoned');
create type public.budget_period as enum ('trip', 'weekly', 'biweekly', 'monthly');
create type public.transaction_source as enum ('shopping_session', 'receipt', 'manual');

-- ---------------------------------------------------------------------------
-- Stores
-- ---------------------------------------------------------------------------
-- household_id null = shared directory row (provider results or sample data),
-- readable by every signed-in user and written only by the service role.
create table public.stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  chain text,
  address text,
  city text,
  state text,
  zip_code text,
  lat double precision,
  lng double precision,
  phone text,
  provider text,
  provider_id text,
  is_sample boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_id)
);
create index stores_household_idx on public.stores (household_id);
create trigger stores_updated_at before update on public.stores for each row execute function public.set_updated_at();

create table public.favorite_stores (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  store_id uuid not null references public.stores (id) on delete cascade,
  label text,
  location_kind text check (location_kind is null or location_kind in ('home','work','other')),
  is_primary boolean not null default false,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (household_id, store_id)
);

-- ---------------------------------------------------------------------------
-- Products and prices
-- ---------------------------------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  household_id uuid references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  brand text,
  category text,
  package_size numeric(12,3) check (package_size is null or package_size > 0),
  package_unit text,
  image_url text,
  data_source public.data_source not null default 'manual',
  external_id text,
  is_sample boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_household_idx on public.products (household_id);
create index products_name_idx on public.products (lower(name));
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();

create table public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  barcode text not null check (barcode ~ '^[0-9]{6,14}$'),
  unique (product_id, barcode)
);
create index product_barcodes_barcode_idx on public.product_barcodes (barcode);

-- Nutrition per serving. `verified` is true only for label or authoritative
-- database values; AI or user estimates stay false and are labeled in the UI.
create table public.product_nutrition (
  product_id uuid primary key references public.products (id) on delete cascade,
  serving_size numeric(10,2),
  serving_unit text,
  servings_per_container numeric(10,2),
  calories numeric(8,1),
  protein_g numeric(8,1),
  carbs_g numeric(8,1),
  fat_g numeric(8,1),
  fiber_g numeric(8,1),
  sugar_g numeric(8,1),
  added_sugar_g numeric(8,1),
  sodium_mg numeric(8,1),
  ingredients text,
  allergens text[] not null default '{}',
  source public.data_source not null default 'manual',
  verified boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.product_prices (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  product_id uuid references public.products (id) on delete cascade,
  item_name text not null,
  store_id uuid references public.stores (id) on delete set null,
  price numeric(10,2) not null check (price >= 0),
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text,
  price_source public.price_source not null,
  observed_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id) on delete set null,
  note text
);
create index product_prices_lookup_idx on public.product_prices (household_id, product_id, store_id, observed_at desc);
create index product_prices_name_idx on public.product_prices (household_id, lower(item_name), observed_at desc);

-- ---------------------------------------------------------------------------
-- Grocery lists
-- ---------------------------------------------------------------------------
create table public.grocery_categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  sort_order int not null default 0,
  is_default boolean not null default false,
  unique (household_id, name)
);

create table public.grocery_lists (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind public.list_kind not null default 'custom',
  visibility public.visibility not null default 'household',
  store_id uuid references public.stores (id) on delete set null,
  budget numeric(10,2) check (budget is null or budget >= 0),
  tax_rate numeric(6,3) check (tax_rate is null or (tax_rate >= 0 and tax_rate < 100)),
  recurrence text check (recurrence is null or recurrence in ('weekly','biweekly','monthly')),
  archived_at timestamptz,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index grocery_lists_household_idx on public.grocery_lists (household_id, updated_at desc);
create trigger grocery_lists_updated_at before update on public.grocery_lists for each row execute function public.set_updated_at();

create or replace function public.can_access_list(lid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.grocery_lists l
    where l.id = lid
      and public.is_household_member(l.household_id)
      and (l.visibility = 'household' or l.owner_id = auth.uid())
  )
$$;

create table public.grocery_list_items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.grocery_lists (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name text not null check (char_length(name) between 1 and 160),
  brand text,
  image_url text,
  quantity numeric(12,3) not null default 1 check (quantity > 0),
  unit text,
  estimated_price numeric(10,2) check (estimated_price is null or estimated_price >= 0),
  estimated_price_source public.price_source,
  actual_price numeric(10,2) check (actual_price is null or actual_price >= 0),
  discount numeric(10,2) not null default 0 check (discount >= 0),
  coupon_note text,
  taxable boolean not null default false,
  store_id uuid references public.stores (id) on delete set null,
  category_id uuid references public.grocery_categories (id) on delete set null,
  status public.item_status not null default 'open',
  optional boolean not null default false,
  notes text,
  substitution text,
  recipe_id uuid,
  sort_order int not null default 0,
  added_by uuid references auth.users (id) on delete set null,
  purchased_by uuid references auth.users (id) on delete set null,
  purchased_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index grocery_list_items_list_idx on public.grocery_list_items (list_id, status);
create index grocery_list_items_household_idx on public.grocery_list_items (household_id, updated_at desc);
create trigger grocery_list_items_updated_at before update on public.grocery_list_items for each row execute function public.set_updated_at();

-- Keep household_id consistent with the list, and stamp who did what.
create or replace function public.stamp_list_item() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select household_id into new.household_id from public.grocery_lists where id = new.list_id;
  if tg_op = 'INSERT' then
    new.added_by := coalesce(auth.uid(), new.added_by);
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  if new.status = 'purchased' and (tg_op = 'INSERT' or old.status <> 'purchased') then
    new.purchased_by := coalesce(auth.uid(), new.purchased_by);
    new.purchased_at := now();
  elsif new.status <> 'purchased' then
    new.purchased_by := null;
    new.purchased_at := null;
  end if;
  return new;
end $$;
create trigger grocery_list_items_stamp before insert or update on public.grocery_list_items
  for each row execute function public.stamp_list_item();

create or replace function public.log_list_item_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare lname text; vis public.visibility;
begin
  select name, visibility into lname, vis from public.grocery_lists where id = coalesce(new.list_id, old.list_id);
  if vis = 'private' or auth.uid() is null then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
    values (new.household_id, auth.uid(), 'added', 'list_item', new.id, format('added %s to %s', new.name, lname));
  elsif tg_op = 'DELETE' then
    insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
    values (old.household_id, auth.uid(), 'removed', 'list_item', old.id, format('removed %s from %s', old.name, lname));
  elsif new.status is distinct from old.status then
    insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
    values (new.household_id, auth.uid(),
      case new.status when 'purchased' then 'purchased' when 'skipped' then 'skipped' else 'reopened' end,
      'list_item', new.id,
      case new.status when 'purchased' then format('bought %s', new.name)
                      when 'skipped' then format('skipped %s', new.name)
                      else format('put %s back on the list', new.name) end);
  end if;
  return coalesce(new, old);
end $$;
create trigger grocery_list_items_activity after insert or update or delete on public.grocery_list_items
  for each row execute function public.log_list_item_activity();

-- ---------------------------------------------------------------------------
-- Shopping sessions
-- ---------------------------------------------------------------------------
create table public.shopping_sessions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  list_id uuid references public.grocery_lists (id) on delete set null,
  store_id uuid references public.stores (id) on delete set null,
  started_by uuid references auth.users (id) on delete set null,
  status public.session_status not null default 'active',
  budget numeric(10,2) check (budget is null or budget >= 0),
  tax_rate numeric(6,3) not null default 0 check (tax_rate >= 0 and tax_rate < 100),
  subtotal numeric(10,2),
  tax numeric(10,2),
  total numeric(10,2),
  actual_checkout_total numeric(10,2) check (actual_checkout_total is null or actual_checkout_total >= 0),
  is_personal boolean not null default false,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index shopping_sessions_household_idx on public.shopping_sessions (household_id, started_at desc);
create trigger shopping_sessions_updated_at before update on public.shopping_sessions for each row execute function public.set_updated_at();

create table public.shopping_session_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.shopping_sessions (id) on delete cascade,
  list_item_id uuid references public.grocery_list_items (id) on delete set null,
  product_id uuid references public.products (id) on delete set null,
  name text not null,
  quantity numeric(12,3) not null,
  unit text,
  unit_price numeric(10,2),
  discount numeric(10,2) not null default 0,
  line_total numeric(10,2),
  tax numeric(10,2) not null default 0,
  price_is_estimate boolean not null default true,
  category text
);
create index shopping_session_items_session_idx on public.shopping_session_items (session_id);

-- ---------------------------------------------------------------------------
-- Budgets and transactions
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade, -- null = shared household budget
  name text not null default 'Groceries',
  period public.budget_period not null default 'weekly',
  amount numeric(10,2) not null check (amount >= 0),
  anchor_date date not null default current_date,
  store_id uuid references public.stores (id) on delete set null,
  category_id uuid references public.grocery_categories (id) on delete set null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index budgets_household_idx on public.budgets (household_id);
create trigger budgets_updated_at before update on public.budgets for each row execute function public.set_updated_at();

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  is_personal boolean not null default false,
  amount numeric(10,2) not null check (amount >= 0),
  store_id uuid references public.stores (id) on delete set null,
  occurred_at timestamptz not null default now(),
  source public.transaction_source not null default 'manual',
  shopping_session_id uuid unique references public.shopping_sessions (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index transactions_household_idx on public.transactions (household_id, occurred_at desc);

-- Finish a trip: snapshot items, write the transaction, close the session.
-- Totals are computed by the app's deterministic calc module and passed in;
-- the database re-checks they are non-negative and the session is open.
create or replace function public.complete_shopping_session(
  p_session_id uuid, p_subtotal numeric, p_tax numeric, p_total numeric,
  p_actual_total numeric, p_items jsonb
) returns uuid language plpgsql security invoker set search_path = public as $$
declare s public.shopping_sessions; tx uuid;
begin
  select * into s from public.shopping_sessions where id = p_session_id for update;
  if not found then raise exception 'session not found'; end if;
  if s.status <> 'active' then raise exception 'session already finished'; end if;
  if p_subtotal < 0 or p_tax < 0 or p_total < 0 or coalesce(p_actual_total, 0) < 0 then
    raise exception 'totals must be non-negative';
  end if;
  insert into public.shopping_session_items (session_id, list_item_id, product_id, name, quantity, unit, unit_price, discount, line_total, tax, price_is_estimate, category)
  select p_session_id, (i ->> 'list_item_id')::uuid, nullif(i ->> 'product_id', '')::uuid, i ->> 'name',
         (i ->> 'quantity')::numeric, i ->> 'unit', (i ->> 'unit_price')::numeric,
         coalesce((i ->> 'discount')::numeric, 0), (i ->> 'line_total')::numeric,
         coalesce((i ->> 'tax')::numeric, 0), coalesce((i ->> 'price_is_estimate')::boolean, true), i ->> 'category'
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i;
  update public.shopping_sessions set status = 'completed', completed_at = now(),
    subtotal = p_subtotal, tax = p_tax, total = p_total, actual_checkout_total = p_actual_total
  where id = p_session_id;
  insert into public.transactions (household_id, user_id, is_personal, amount, store_id, source, shopping_session_id)
  values (s.household_id, auth.uid(), s.is_personal, coalesce(p_actual_total, p_total), s.store_id, 'shopping_session', p_session_id)
  returning id into tx;
  -- Record prices actually paid as household price history.
  insert into public.product_prices (household_id, product_id, item_name, store_id, price, quantity, unit, price_source, recorded_by)
  select s.household_id, nullif(i ->> 'product_id', '')::uuid, i ->> 'name', s.store_id,
         (i ->> 'unit_price')::numeric, 1, i ->> 'unit', 'user_entered', auth.uid()
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) i
  where coalesce((i ->> 'price_is_estimate')::boolean, true) = false and (i ->> 'unit_price') is not null;
  insert into public.household_activity (household_id, actor_id, action, entity_type, entity_id, summary)
  values (s.household_id, auth.uid(), 'completed', 'shopping_session', p_session_id,
          format('finished a shopping trip ($%s)', to_char(coalesce(p_actual_total, p_total), 'FM999990.00')));
  return tx;
end $$;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.stores enable row level security;
alter table public.favorite_stores enable row level security;
alter table public.products enable row level security;
alter table public.product_barcodes enable row level security;
alter table public.product_nutrition enable row level security;
alter table public.product_prices enable row level security;
alter table public.grocery_categories enable row level security;
alter table public.grocery_lists enable row level security;
alter table public.grocery_list_items enable row level security;
alter table public.shopping_sessions enable row level security;
alter table public.shopping_session_items enable row level security;
alter table public.budgets enable row level security;
alter table public.transactions enable row level security;

create policy "stores: directory or household read" on public.stores
  for select to authenticated using (household_id is null or public.is_household_member(household_id));
create policy "stores: members write household stores" on public.stores
  for all to authenticated using (household_id is not null and public.is_household_member(household_id))
  with check (household_id is not null and public.is_household_member(household_id));

create policy "favorite stores: members" on public.favorite_stores
  for all to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));

create policy "products: directory or household read" on public.products
  for select to authenticated using (household_id is null or public.is_household_member(household_id));
create policy "products: members write household products" on public.products
  for all to authenticated using (household_id is not null and public.is_household_member(household_id))
  with check (household_id is not null and public.is_household_member(household_id));

create or replace function public.can_read_product(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.products p where p.id = pid and (p.household_id is null or public.is_household_member(p.household_id)))
$$;
create or replace function public.can_write_product(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.products p where p.id = pid and p.household_id is not null and public.is_household_member(p.household_id))
$$;

create policy "barcodes: read" on public.product_barcodes for select to authenticated using (public.can_read_product(product_id));
create policy "barcodes: write" on public.product_barcodes for all to authenticated using (public.can_write_product(product_id)) with check (public.can_write_product(product_id));
create policy "nutrition: read" on public.product_nutrition for select to authenticated using (public.can_read_product(product_id));
create policy "nutrition: write" on public.product_nutrition for all to authenticated using (public.can_write_product(product_id)) with check (public.can_write_product(product_id));

-- Users may only record manual or receipt prices; verified retailer prices
-- are written by the server with the service role.
create policy "prices: members read" on public.product_prices
  for select to authenticated using (public.is_household_member(household_id));
create policy "prices: members record" on public.product_prices
  for insert to authenticated with check (
    public.is_household_member(household_id) and price_source in ('user_entered', 'receipt', 'estimated')
  );
create policy "prices: recorder deletes" on public.product_prices
  for delete to authenticated using (recorded_by = auth.uid());

create policy "categories: members" on public.grocery_categories
  for all to authenticated using (public.is_household_member(household_id)) with check (public.is_household_member(household_id));

create policy "lists: read shared or own" on public.grocery_lists
  for select to authenticated using (public.is_household_member(household_id) and (visibility = 'household' or owner_id = auth.uid()));
create policy "lists: members create own" on public.grocery_lists
  for insert to authenticated with check (public.is_household_member(household_id) and owner_id = auth.uid());
create policy "lists: edit shared or own" on public.grocery_lists
  for update to authenticated using (public.is_household_member(household_id) and (visibility = 'household' or owner_id = auth.uid()))
  with check (public.is_household_member(household_id) and (visibility = 'household' or owner_id = auth.uid()));
create policy "lists: owner or admin deletes" on public.grocery_lists
  for delete to authenticated using (owner_id = auth.uid() or public.has_household_role(household_id, 'admin'));

create policy "items: via list" on public.grocery_list_items
  for all to authenticated using (public.can_access_list(list_id)) with check (public.can_access_list(list_id));

create policy "sessions: members" on public.shopping_sessions
  for select to authenticated using (public.is_household_member(household_id) and (not is_personal or started_by = auth.uid()));
create policy "sessions: members start" on public.shopping_sessions
  for insert to authenticated with check (public.is_household_member(household_id) and started_by = auth.uid());
create policy "sessions: members update" on public.shopping_sessions
  for update to authenticated using (public.is_household_member(household_id) and (not is_personal or started_by = auth.uid()))
  with check (public.is_household_member(household_id));

create policy "session items: via session" on public.shopping_session_items
  for select to authenticated using (exists (select 1 from public.shopping_sessions s where s.id = session_id));
create policy "session items: insert via session" on public.shopping_session_items
  for insert to authenticated with check (exists (select 1 from public.shopping_sessions s where s.id = session_id and s.status = 'active'));

create policy "budgets: shared or own" on public.budgets
  for select to authenticated using (public.is_household_member(household_id) and (owner_id is null or owner_id = auth.uid()));
create policy "budgets: admins manage shared, users manage own" on public.budgets
  for all to authenticated
  using (public.is_household_member(household_id) and (owner_id = auth.uid() or (owner_id is null and public.has_household_role(household_id, 'admin'))))
  with check (public.is_household_member(household_id) and (owner_id = auth.uid() or (owner_id is null and public.has_household_role(household_id, 'admin'))));

create policy "transactions: shared or own" on public.transactions
  for select to authenticated using (public.is_household_member(household_id) and (not is_personal or user_id = auth.uid()));
create policy "transactions: record own" on public.transactions
  for insert to authenticated with check (public.is_household_member(household_id) and user_id = auth.uid());
create policy "transactions: edit own" on public.transactions
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_household_member(household_id));
create policy "transactions: delete own" on public.transactions
  for delete to authenticated using (user_id = auth.uid());
