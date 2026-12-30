-- RLS + place_orders tests. Run against a database that has the migrations applied:
--   npm run db:test      (= supabase db query --remote --yes -f supabase/tests/rls.sql)
--
-- Everything runs inside ONE statement (a DO block) and always ends with an exception, so every
-- fixture row (fake users, farms, products, orders) is rolled back. Nothing is left behind.
-- Pass  -> error message starts with  RLS_TESTS_PASSED
-- Fail  -> error message starts with  TEST FAILED: <what>
do $test$
declare
  t int := 0; -- checks passed
  n int;
  s bigint;
  v_d date := (now() at time zone 'Europe/Podgorica')::date + 2;
  v_sx uuid := gen_random_uuid(); -- seller X
  v_sy uuid := gen_random_uuid(); -- seller Y
  v_a uuid := gen_random_uuid(); -- buyer A
  v_b uuid := gen_random_uuid(); -- buyer B
  v_fx uuid := gen_random_uuid(); -- farm X (owner seller X)
  v_fy uuid := gen_random_uuid(); -- farm Y (owner seller Y)
  v_fz uuid := gen_random_uuid(); -- farm Z (no owner, picks up only on one weekday)
  v_px uuid := gen_random_uuid(); -- product at X, 500 cents
  v_px_out uuid := gen_random_uuid(); -- product at X, out of stock
  v_py uuid := gen_random_uuid(); -- product at Y, 1000 cents
  v_pz uuid := gen_random_uuid(); -- product at Z
  v_ox uuid; -- A's order at X
  v_oy uuid; -- A's order at Y
  v_sw uuid := gen_random_uuid(); -- seller W (farm waiting for approval)
  v_c uuid := gen_random_uuid(); -- buyer C (approval and retry tests at the end)
  v_fw uuid := gen_random_uuid(); -- farm W (owner seller W, NOT approved yet)
  v_pw uuid := gen_random_uuid(); -- product at W
  v_req uuid := gen_random_uuid(); -- request id for the retry tests
  v_first uuid; -- order id from the first call with v_req
  v_obj_x text; -- storage paths
  v_obj_y text;
begin
  ---------------------------------------------------------------- fixtures (as postgres)
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_sx, 'sx-' || v_sx || '@test.invalid', '{"role":"seller","display_name":"Seller X"}'),
    (v_sy, 'sy-' || v_sy || '@test.invalid', '{"role":"seller","display_name":"Seller Y"}'),
    (v_a, 'a-' || v_a || '@test.invalid', '{"display_name":"Buyer A"}'),
    (v_b, 'b-' || v_b || '@test.invalid', '{"role":"admin","display_name":"Buyer B"}'); -- admin is not a role: becomes buyer
  if (select role from public.profiles where id = v_b) <> 'buyer' then raise exception 'TEST FAILED: unknown role must become buyer'; end if;
  if (select role from public.profiles where id = v_sx) <> 'seller' then raise exception 'TEST FAILED: seller role from sign-up'; end if;
  t := t + 2;
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_sw, 'sw-' || v_sw || '@test.invalid', '{"role":"seller","display_name":"Seller W"}'),
    (v_c, 'c-' || v_c || '@test.invalid', '{"display_name":"Buyer C"}');

  -- farms X, Y, Z are approved (as the demo farms are); farm W is new and waits for the admin
  insert into public.farms (id, owner_id, approved, name, town, lat, lng, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour) values
    (v_fx, v_sx, true, 'Test X', 'Podgorica', 42.4, 19.2, 'x', 'x', array[0,1,2,3,4,5,6]::smallint[], 0, 24),
    (v_fy, v_sy, true, 'Test Y', 'Podgorica', 42.4, 19.2, 'y', 'y', array[0,1,2,3,4,5,6]::smallint[], 0, 24),
    (v_fz, null, true, 'Test Z', 'Podgorica', 42.4, 19.2, 'z', 'z', array[extract(dow from v_d)::smallint], 0, 24);
  insert into public.farms (id, owner_id, name, town, lat, lng, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour) values
    (v_fw, v_sw, 'Test W', 'Podgorica', 42.4, 19.2, 'w', 'w', array[0,1,2,3,4,5,6]::smallint[], 0, 24); -- approved is left at its default
  if (select approved from public.farms where id = v_fw) is not false then raise exception 'TEST FAILED: a new farm must start not approved'; end if;
  if (select count(*) from public.farms where id in (v_fx, v_fy, v_fz) and approved) <> 3 then raise exception 'TEST FAILED: fixtures approved'; end if;
  t := t + 2;
  insert into public.products (id, farm_id, name, category, price_cents, unit, in_stock) values
    (v_px, v_fx, 'X proizvod', 'veggies', 500, 'kg', true),
    (v_px_out, v_fx, 'X nema', 'fruit', 300, 'kg', false),
    (v_py, v_fy, 'Y proizvod', 'dairy', 1000, 'kg', true),
    (v_pz, v_fz, 'Z proizvod', 'eggs', 200, 'kom', true),
    (v_pw, v_fw, 'W proizvod', 'honey', 800, 'tegla', true);

  ---------------------------------------------------------------- anon
  reset role; set local role anon;
  select count(*) into n from public.farms where id in (v_fx, v_fy, v_fz);
  if n <> 3 then raise exception 'TEST FAILED: anon must read farms'; end if; t := t + 1;
  select count(*) into n from public.products where id in (v_px, v_py, v_pz);
  if n <> 3 then raise exception 'TEST FAILED: anon must read products'; end if; t := t + 1;
  begin perform 1 from public.orders; raise exception 'TEST FAILED: anon must not read orders';
  exception when insufficient_privilege then t := t + 1; end;
  begin perform 1 from public.profiles; raise exception 'TEST FAILED: anon must not read profiles';
  exception when insufficient_privilege then t := t + 1; end;
  begin perform public.place_orders(('[{"product_id":"' || v_px || '","qty":1}]')::jsonb, '{}'::jsonb); raise exception 'TEST FAILED: anon must not place orders';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.products set price_cents = 1 where id = v_px; get diagnostics n = row_count;
    if n <> 0 then raise exception 'TEST FAILED: anon changed a product'; end if; t := t + 1;
  exception when insufficient_privilege then t := t + 1; end;

  ---------------------------------------------------------------- buyer A places orders
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  set local role authenticated;

  select count(*), sum(total_cents) into n, s from public.place_orders(
    json_build_array(json_build_object('product_id', v_px, 'qty', 2), json_build_object('product_id', v_py, 'qty', 1))::jsonb,
    json_build_object(v_fx, v_d, v_fy, v_d)::jsonb);
  if n <> 2 or s <> 2000 then raise exception 'TEST FAILED: two farms -> two orders, totals 2x500 + 1x1000 (got % orders, % cents)', n, s; end if; t := t + 1;
  select id into v_ox from public.orders where farm_id = v_fx and buyer_id = v_a;
  select id into v_oy from public.orders where farm_id = v_fy and buyer_id = v_a;
  if v_ox is null or v_oy is null then raise exception 'TEST FAILED: buyer sees own orders'; end if; t := t + 1;
  if (select total_cents from public.orders where id = v_ox) <> 1000 or (select total_cents from public.orders where id = v_oy) <> 1000 then
    raise exception 'TEST FAILED: server-side totals'; end if; t := t + 1;
  select count(*) into n from public.order_items where order_id in (v_ox, v_oy);
  if n <> 2 then raise exception 'TEST FAILED: buyer sees own order items'; end if; t := t + 1;
  if (select price_cents from public.order_items where order_id = v_ox) <> 500 then raise exception 'TEST FAILED: item price copied from product'; end if; t := t + 1;

  -- same product twice in the cart is merged; changing the product price later does not change the order
  select count(*) into n from public.place_orders(
    json_build_array(json_build_object('product_id', v_pz, 'qty', 1), json_build_object('product_id', v_pz, 'qty', 2))::jsonb,
    json_build_object(v_fz, v_d)::jsonb);
  if n <> 1 or (select total_cents from public.orders where farm_id = v_fz and buyer_id = v_a) <> 600 then raise exception 'TEST FAILED: duplicate lines merged'; end if; t := t + 1;

  -- the client cannot write orders, items or totals
  begin insert into public.orders (buyer_id, farm_id, buyer_name, pickup_date, total_cents) values (v_a, v_fx, 'A', v_d, 1);
    raise exception 'TEST FAILED: buyer inserted an order';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into public.order_items (order_id, name, unit, price_cents, qty) values (v_ox, 'x', 'kg', 1, 1);
    raise exception 'TEST FAILED: buyer inserted an order item';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.orders set total_cents = 1 where id = v_ox;
    raise exception 'TEST FAILED: buyer changed a total';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.order_items set price_cents = 1 where order_id = v_ox;
    raise exception 'TEST FAILED: buyer changed an item price';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.orders set status = 'confirmed' where id = v_ox;
    raise exception 'TEST FAILED: buyer confirmed own order';
  exception when insufficient_privilege or check_violation then t := t + 1; end; -- trigger or RLS, either denies
  begin update public.profiles set role = 'seller' where id = v_a;
    raise exception 'TEST FAILED: buyer made themselves seller';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into public.farms (owner_id, name, town, lat, lng, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
    values (v_a, 'Lažna farma', 't', 1, 1, 'a', 'h', array[1]::smallint[], 8, 12);
    raise exception 'TEST FAILED: buyer created a farm';
  exception when insufficient_privilege then t := t + 1; end;

  -- invalid carts
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 0))::jsonb, json_build_object(v_fx, v_d)::jsonb);
    raise exception 'TEST FAILED: qty 0 accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders('[]'::jsonb, '{}'::jsonb);
    raise exception 'TEST FAILED: empty cart accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px_out, 'qty', 1))::jsonb, json_build_object(v_fx, v_d)::jsonb);
    raise exception 'TEST FAILED: out-of-stock product accepted';
  exception when raise_exception then if sqlerrm <> 'product unavailable' then raise; end if; t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', gen_random_uuid(), 'qty', 1))::jsonb, '{}'::jsonb);
    raise exception 'TEST FAILED: unknown product accepted';
  exception when raise_exception then if sqlerrm <> 'product unavailable' then raise; end if; t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 1))::jsonb, '{}'::jsonb);
    raise exception 'TEST FAILED: missing pickup date accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d + 1)::jsonb);
    raise exception 'TEST FAILED: pickup on a day the farm is closed accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 1))::jsonb, json_build_object(v_fx, v_d - 5)::jsonb);
    raise exception 'TEST FAILED: pickup date in the past accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 60), json_build_object('product_id', v_px, 'qty', 60))::jsonb, json_build_object(v_fx, v_d)::jsonb);
    raise exception 'TEST FAILED: merged qty above 99 accepted';
  exception when raise_exception then if sqlerrm <> 'product unavailable' then raise; end if; t := t + 1; end;
  -- a failed order must leave nothing behind (atomic): the cart above had a valid farm X line
  select count(*) into n from public.orders where buyer_id = v_a;
  if n <> 3 then raise exception 'TEST FAILED: failed place_orders left partial orders (% orders)', n; end if; t := t + 1;

  ---------------------------------------------------------------- buyer B sees nothing of A
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_b::text, true);
  set local role authenticated;
  select count(*) into n from public.orders;
  if n <> 0 then raise exception 'TEST FAILED: buyer B sees %s orders', n; end if; t := t + 1;
  select count(*) into n from public.order_items;
  if n <> 0 then raise exception 'TEST FAILED: buyer B sees order items'; end if; t := t + 1;
  select count(*) into n from public.profiles;
  if n <> 1 then raise exception 'TEST FAILED: buyer B sees other profiles (%)', n; end if; t := t + 1;
  update public.orders set status = 'cancelled' where id = v_ox; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: buyer B cancelled A''s order'; end if; t := t + 1;

  ---------------------------------------------------------------- seller X
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sx::text, true);
  set local role authenticated;
  select count(*) into n from public.orders;
  if n <> 1 then raise exception 'TEST FAILED: seller X must see exactly the order for their farm (%)', n; end if; t := t + 1;
  select count(*) into n from public.order_items;
  if n <> 1 then raise exception 'TEST FAILED: seller X must see only items of their order (%)', n; end if; t := t + 1;
  select count(*) into n from public.profiles where id = v_a;
  if n <> 1 then raise exception 'TEST FAILED: seller X must see the name of their buyer'; end if; t := t + 1;
  select count(*) into n from public.profiles where id = v_b;
  if n <> 0 then raise exception 'TEST FAILED: seller X must not see unrelated buyers'; end if; t := t + 1;
  begin update public.orders set total_cents = 1 where id = v_ox;
    raise exception 'TEST FAILED: seller changed a total';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.orders set status = 'picked_up' where id = v_ox;
    raise exception 'TEST FAILED: seller skipped confirm/ready';
  exception when check_violation then t := t + 1; end;
  update public.orders set status = 'confirmed' where id = v_ox; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller confirms own order'; end if; t := t + 1;
  update public.orders set status = 'ready' where id = v_ox; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller marks ready'; end if; t := t + 1;
  update public.orders set status = 'cancelled' where id = v_oy; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X touched the order of farm Y'; end if; t := t + 1;
  -- own products / farm
  update public.products set price_cents = 600 where id = v_px; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller edits own product'; end if; t := t + 1;
  update public.products set price_cents = 1 where id = v_py; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X changed a product of farm Y'; end if; t := t + 1;
  begin insert into public.products (farm_id, name, category, price_cents, unit) values (v_fy, 'Podmetnut', 'eggs', 100, 'kom');
    raise exception 'TEST FAILED: seller X added a product to farm Y';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.products set farm_id = v_fy where id = v_px;
    raise exception 'TEST FAILED: seller moved a product to another farm';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.farms set owner_id = v_sy where id = v_fx;
    raise exception 'TEST FAILED: seller changed farm owner';
  exception when insufficient_privilege then t := t + 1; end;
  update public.farms set name = 'Test X 2' where id = v_fx; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller edits own farm'; end if; t := t + 1;
  update public.farms set name = 'Preotet' where id = v_fy; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X edited farm Y'; end if; t := t + 1;
  update public.farms set name = 'Preotet' where id = v_fz; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X edited an unowned farm'; end if; t := t + 1;
  -- price snapshot: A's order item keeps 500 even though the product is now 600
  if (select price_cents from public.order_items where order_id = v_ox) <> 500 then raise exception 'TEST FAILED: order item price must not follow the product'; end if; t := t + 1;

  ---------------------------------------------------------------- buyer A cancels
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  set local role authenticated;
  update public.orders set status = 'cancelled' where id = v_oy; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: buyer cancels own pending order'; end if; t := t + 1;
  update public.orders set status = 'cancelled' where id = v_ox; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: buyer cancelled an order the farm already marked ready'; end if; t := t + 1;

  ---------------------------------------------------------------- seller Y
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sy, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sy::text, true);
  set local role authenticated;
  select count(*) into n from public.orders;
  if n <> 1 then raise exception 'TEST FAILED: seller Y must see exactly one order (%)', n; end if; t := t + 1;
  begin update public.orders set status = 'confirmed' where id = v_oy;
    raise exception 'TEST FAILED: cancelled order was reopened';
  exception when check_violation then t := t + 1; end;

  ---------------------------------------------------------------- step 7: approval, sellers, retries
  -- anon sees only approved farms and their products
  reset role; set local role anon;
  select count(*) into n from public.farms where id = v_fw;
  if n <> 0 then raise exception 'TEST FAILED: anon sees a farm that is not approved'; end if; t := t + 1;
  select count(*) into n from public.products where id = v_pw;
  if n <> 0 then raise exception 'TEST FAILED: anon sees products of a farm that is not approved'; end if; t := t + 1;
  select count(*) into n from storage.objects;
  if n <> 0 then raise exception 'TEST FAILED: anon can list stored pictures'; end if; t := t + 1;
  begin insert into storage.objects (bucket_id, name) values ('farm-images', v_fx || '/anon.jpg');
    raise exception 'TEST FAILED: anon uploaded a picture';
  exception when insufficient_privilege then t := t + 1; end;

  -- buyer C: does not see farm W; cannot order from it; retries do not double orders
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  set local role authenticated;
  select count(*) into n from public.farms where id = v_fw;
  if n <> 0 then raise exception 'TEST FAILED: buyer sees a farm that is not approved'; end if; t := t + 1;
  select count(*) into n from public.products where id = v_pw;
  if n <> 0 then raise exception 'TEST FAILED: buyer sees products of a farm that is not approved'; end if; t := t + 1;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_pw, 'qty', 1))::jsonb, json_build_object(v_fw, v_d)::jsonb);
    raise exception 'TEST FAILED: ordered from a farm that is not approved';
  exception when raise_exception then if sqlerrm <> 'product unavailable' then raise; end if; t := t + 1; end;
  begin insert into public.farms (owner_id, approved, name, town, lat, lng, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
    values (v_c, true, 'Lažna farma 2', 't', 1, 1, 'a', 'h', array[1]::smallint[], 8, 12);
    raise exception 'TEST FAILED: buyer created an approved farm';
  exception when insufficient_privilege then t := t + 1; end;

  -- same request id = same orders, nothing doubled
  select id into v_first from public.place_orders(
    json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d)::jsonb, v_req);
  if v_first is null then raise exception 'TEST FAILED: first call with a request id creates the order'; end if; t := t + 1;
  select count(*) into n from public.place_orders(
    json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d)::jsonb, v_req);
  if n <> 1 or (select count(*) from public.orders where buyer_id = v_c) <> 1 then raise exception 'TEST FAILED: repeated request id made a second order'; end if; t := t + 1;
  if (select id from public.place_orders(
    json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d)::jsonb, v_req)) is distinct from v_first then
    raise exception 'TEST FAILED: repeated request id returned a different order'; end if; t := t + 1;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_pz, 'qty', 2))::jsonb, json_build_object(v_fz, v_d)::jsonb, v_req);
    raise exception 'TEST FAILED: request id reused for another cart';
  exception when invalid_parameter_value then t := t + 1; end;
  select count(*) into n from public.place_orders(
    json_build_array(json_build_object('product_id', v_pz, 'qty', 2))::jsonb, json_build_object(v_fz, v_d)::jsonb, gen_random_uuid());
  if n <> 1 or (select count(*) from public.orders where buyer_id = v_c) <> 2 then raise exception 'TEST FAILED: a new request id must create a new order'; end if; t := t + 1;
  if (select count(*) from pg_proc where proname = 'place_orders' and pronamespace = 'public'::regnamespace) <> 1 then
    raise exception 'TEST FAILED: the old two-argument place_orders still exists'; end if; t := t + 1;

  -- seller X: no orders, cannot see or touch farm W, cannot touch pictures of others
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sx::text, true);
  set local role authenticated;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d)::jsonb);
    raise exception 'TEST FAILED: a seller placed an order';
  exception when insufficient_privilege then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_pz, 'qty', 1))::jsonb, json_build_object(v_fz, v_d)::jsonb, gen_random_uuid());
    raise exception 'TEST FAILED: a seller placed an order with a request id';
  exception when insufficient_privilege then t := t + 1; end;
  select count(*) into n from public.farms where id = v_fw;
  if n <> 0 then raise exception 'TEST FAILED: seller X sees farm W'; end if; t := t + 1;
  select count(*) into n from public.products where id = v_pw;
  if n <> 0 then raise exception 'TEST FAILED: seller X sees products of farm W'; end if; t := t + 1;
  update public.products set price_cents = 1 where id = v_pw; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X changed a product of farm W'; end if; t := t + 1;
  delete from public.products where id in (v_pw, v_py); get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X deleted products of other farms'; end if; t := t + 1;
  delete from public.farms where id in (v_fw, v_fy, v_fz); get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X deleted other farms'; end if; t := t + 1;
  begin update public.farms set approved = true where id = v_fx;
    raise exception 'TEST FAILED: seller approved their own farm (update)';
  exception when insufficient_privilege then t := t + 1; end;
  begin update public.farms set approved = true where id = v_fw;
    raise exception 'TEST FAILED: seller approved a farm (update)';
  exception when insufficient_privilege then t := t + 1; end;

  -- pictures: own folder yes, other folders no
  v_obj_x := v_fx || '/logo-test.jpg';
  v_obj_y := v_fy || '/logo-test.jpg';
  insert into storage.objects (bucket_id, name) values ('farm-images', v_obj_x);
  t := t + 1; -- seller X can upload into the folder of their own farm
  begin insert into storage.objects (bucket_id, name) values ('farm-images', v_obj_y);
    raise exception 'TEST FAILED: seller X uploaded into the folder of farm Y';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('farm-images', v_fw || '/logo-test.jpg');
    raise exception 'TEST FAILED: seller X uploaded into the folder of farm W';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('farm-images', 'not-a-farm/logo-test.jpg');
    raise exception 'TEST FAILED: upload into a folder that is not a farm';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into storage.objects (bucket_id, name) values ('farm-images', 'loose-file.jpg');
    raise exception 'TEST FAILED: upload outside any farm folder';
  exception when insufficient_privilege then t := t + 1; end;
  begin -- no update policy: either no row is touched or the statement is refused, never a rename
    update storage.objects set name = v_fx || '/renamed.jpg' where name = v_obj_x; get diagnostics n = row_count;
    if n <> 0 then raise exception 'TEST FAILED: a stored picture was changed in place'; end if; t := t + 1;
  exception when insufficient_privilege then t := t + 1; end;

  -- seller Y puts a picture in their own folder
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sy, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sy::text, true);
  set local role authenticated;
  insert into storage.objects (bucket_id, name) values ('farm-images', v_obj_y);
  select count(*) into n from storage.objects where name in (v_obj_x, v_obj_y);
  if n <> 1 then raise exception 'TEST FAILED: seller Y sees pictures of other farms (%)', n; end if; t := t + 1;

  -- seller X cannot delete the picture of farm Y, but can delete their own
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sx::text, true);
  perform set_config('storage.allow_delete_query', 'true', true); -- lets plain SQL delete rows (the Storage API does the same)
  set local role authenticated;
  delete from storage.objects where name = v_obj_y; get diagnostics n = row_count;
  if n <> 0 then raise exception 'TEST FAILED: seller X deleted the picture of farm Y'; end if; t := t + 1;
  delete from storage.objects where name = v_obj_x; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller X deletes their own picture'; end if; t := t + 1;

  -- the bucket itself: public, small, only image types
  reset role;
  if not exists (
    select 1 from storage.buckets
    where id = 'farm-images' and public and file_size_limit = 2097152
      and allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
  ) then raise exception 'TEST FAILED: bucket farm-images must be public, 2 MB, jpeg/png/webp only'; end if; t := t + 1;

  -- seller W: sees own farm waiting for approval, cannot approve it, works until the admin does
  perform set_config('request.jwt.claims', json_build_object('sub', v_sw, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_sw::text, true);
  set local role authenticated;
  select count(*) into n from public.farms where id = v_fw and not approved;
  if n <> 1 then raise exception 'TEST FAILED: the owner must see their farm before approval'; end if; t := t + 1;
  select count(*) into n from public.products where id = v_pw;
  if n <> 1 then raise exception 'TEST FAILED: the owner must see their products before approval'; end if; t := t + 1;
  insert into public.products (farm_id, name, category, price_cents, unit) values (v_fw, 'Drugi W', 'honey', 900, 'tegla');
  t := t + 1; -- the owner can add products while waiting
  begin update public.farms set approved = true where id = v_fw;
    raise exception 'TEST FAILED: seller W approved their own farm';
  exception when insufficient_privilege then t := t + 1; end;
  begin insert into public.farms (owner_id, approved, name, town, lat, lng, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
    values (v_sw, true, 'Druga W', 't', 1, 1, 'a', 'h', array[1]::smallint[], 8, 12);
    raise exception 'TEST FAILED: seller inserted a farm with approved = true';
  exception when insufficient_privilege then t := t + 1; end;
  update public.farms set name = 'Test W 2' where id = v_fw; get diagnostics n = row_count;
  if n <> 1 then raise exception 'TEST FAILED: seller W edits own farm before approval'; end if; t := t + 1;

  -- the admin approves in the dashboard (postgres role): now everybody sees farm W and can order
  reset role;
  update public.farms set approved = true where id = v_fw;
  set local role anon;
  select count(*) into n from public.farms where id = v_fw;
  if n <> 1 then raise exception 'TEST FAILED: anon sees an approved farm'; end if; t := t + 1;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', v_c, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_c::text, true);
  set local role authenticated;
  select count(*) into n from public.place_orders(
    json_build_array(json_build_object('product_id', v_pw, 'qty', 1))::jsonb, json_build_object(v_fw, v_d)::jsonb, gen_random_uuid());
  if n <> 1 then raise exception 'TEST FAILED: ordering from an approved farm'; end if; t := t + 1;

  reset role;
  raise exception 'RLS_TESTS_PASSED: % checks (all fixtures rolled back)', t;
end
$test$;
