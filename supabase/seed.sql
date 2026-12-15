-- ===========================================================================
-- SAMPLE DATA for local development only (`supabase db reset` runs this).
-- Every row is marked is_sample = true or named "(Sample)", and sample prices
-- are stored with price_source = 'estimated'. None of it is real retailer data.
-- Do not run against production.
--
-- Sign in locally with: demo@example.com / demo-password-123
-- ===========================================================================

do $$
declare
  demo uuid := '11111111-1111-4111-8111-111111111111';
  hid uuid;
  lid uuid;
  rid uuid;
  cat_produce uuid; cat_bev uuid; cat_pantry uuid; cat_breakfast uuid; cat_dairy uuid;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (demo, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'demo@example.com',
          extensions.crypt('demo-password-123', extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', '{"display_name":"Demo (Sample)"}', now(), now())
  on conflict (id) do nothing;

  perform set_config('request.jwt.claim.sub', demo::text, true);
  hid := public.create_household('Sample Household', 8.9);
  update public.households set is_sample = true where id = hid;
  update public.profiles set onboarded_at = now() where id = demo;

  select id into cat_produce from public.grocery_categories where household_id = hid and name = 'Produce';
  select id into cat_bev from public.grocery_categories where household_id = hid and name = 'Beverages';
  select id into cat_pantry from public.grocery_categories where household_id = hid and name = 'Pantry';
  select id into cat_breakfast from public.grocery_categories where household_id = hid and name = 'Breakfast';
  select id into cat_dairy from public.grocery_categories where household_id = hid and name = 'Dairy and refrigerated';

  insert into public.budgets (household_id, name, period, amount, anchor_date)
  values (hid, 'Weekly groceries (Sample)', 'weekly', 150, current_date - extract(dow from current_date)::int);

  insert into public.grocery_lists (household_id, owner_id, name, kind, budget, tax_rate, is_sample)
  values (hid, demo, 'This week (Sample)', 'weekly', 150, 8.9, true) returning id into lid;

  insert into public.grocery_list_items (list_id, household_id, name, quantity, unit, estimated_price, estimated_price_source, category_id, taxable, notes)
  values
    (lid, hid, 'Bananas', 6, 'each', 0.25, 'estimated', cat_produce, false, 'Sample estimated price'),
    (lid, hid, 'Caramel rice cakes', 1, 'bag', 3.50, 'estimated', cat_breakfast, false, 'Sample estimated price'),
    (lid, hid, 'Peanut butter', 1, 'jar', 4.00, 'estimated', cat_pantry, false, 'Sample estimated price'),
    (lid, hid, 'Powdered peanut butter', 1, 'jar', 6.50, 'estimated', cat_pantry, false, 'Sample estimated price'),
    (lid, hid, 'Milk', 1, 'gallon', 4.00, 'estimated', cat_dairy, false, 'Sample estimated price'),
    (lid, hid, 'Diet soda 12-pack', 1, 'pack', 8.00, 'estimated', cat_bev, true, 'Sample estimated price');

  rid := public.save_recipe(
    jsonb_build_object(
      'household_id', hid, 'title', 'Chocolate peanut butter protein spread (Sample)',
      'description', 'Sample recipe. A thick spread for rice cakes, prepared once for the work week.',
      'servings', 5, 'prep_minutes', 10, 'cook_minutes', 0, 'difficulty', 'easy',
      'meal_types', jsonb_build_array('breakfast'), 'appliances', jsonb_build_array(),
      'allergens', jsonb_build_array('peanuts', 'milk'),
      'storage_instructions', 'Refrigerate in a sealed container. Keep rice cakes and bananas separate until serving.',
      'reheating_instructions', 'Serve cold. Stir before spreading.',
      'source', 'sample'),
    jsonb_build_array(
      jsonb_build_object('name', 'Chocolate whey protein powder', 'quantity', 5, 'unit', 'scoop'),
      jsonb_build_object('name', 'Powdered peanut butter', 'quantity', 10, 'unit', 'tbsp'),
      jsonb_build_object('name', 'Peanut butter', 'quantity', 5, 'unit', 'tbsp'),
      jsonb_build_object('name', 'Unsweetened cocoa powder', 'quantity', 5, 'unit', 'tsp'),
      jsonb_build_object('name', 'Water or milk', 'quantity', 0.75, 'unit', 'cup')),
    jsonb_build_array(
      'Whisk the protein powder, powdered peanut butter and cocoa in a bowl.',
      'Add the peanut butter, then the water or milk a tablespoon at a time until thick and spreadable.',
      'Divide into five containers and refrigerate.')
  );
  update public.recipes set is_sample = true where id = rid;
end $$;
