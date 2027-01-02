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
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 2.5))::jsonb, json_build_object(v_fx, v_d)::jsonb);
    raise exception 'TEST FAILED: qty 2.5 accepted';
  exception when invalid_parameter_value then t := t + 1; end;
  begin perform public.place_orders(json_build_array(json_build_object('product_id', v_px, 'qty', 'abc'))::jsonb, json_build_object(v_fx, v_d)::jsonb);
    raise exception 'TEST FAILED: qty "abc" accepted';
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

  ---------------------------------------------------------------- step 9: messages and the farm's reply
  reset role;
  declare
    v_e uuid := gen_random_uuid();         -- buyer E
    v_oe uuid;                              -- E's order at farm X (with a message)
    v_oy2 uuid;                             -- E's order at farm Y (message of 300 characters)
    v_oc uuid;                              -- E's second order at farm X (no message)
    v_r1 uuid := gen_random_uuid();         -- request id of E's first order
    v_long text := repeat('x', 301);
    v_mail text;
    k int;
    v_cart_x jsonb := json_build_array(json_build_object('product_id', v_px, 'qty', 1))::jsonb;
    v_cart_y jsonb := json_build_array(json_build_object('product_id', v_py, 'qty', 1))::jsonb;
  begin
    insert into auth.users (id, email, raw_user_meta_data)
      values (v_e, 'e-' || v_e || '@test.invalid', '{"display_name":"Buyer E"}');
    v_mail := 'e-' || v_e || '@test.invalid';

    -- buyer E orders with a message; the email comes from the account
    perform set_config('request.jwt.claims', json_build_object('sub', v_e, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_e::text, true);
    set local role authenticated;
    select id into v_oe from public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, v_r1,
      json_build_object(v_fx, '  Dolazimo između 10 i 13  ')::jsonb);
    if (select buyer_note from public.orders where id = v_oe) is distinct from 'Dolazimo između 10 i 13' then
      raise exception 'TEST FAILED: buyer message is saved (trimmed)'; end if; t := t + 1;
    if (select buyer_email from public.orders where id = v_oe) is distinct from v_mail then
      raise exception 'TEST FAILED: buyer email must come from auth.users'; end if; t := t + 1;

    -- a repeated call (same request id) with another message, or none, makes no second order and keeps the first message
    select count(*) into k from public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, v_r1,
      json_build_object(v_fx, 'Druga poruka')::jsonb);
    if k <> 1 or (select count(*) from public.orders where buyer_id = v_e) <> 1
       or (select buyer_note from public.orders where id = v_oe) is distinct from 'Dolazimo između 10 i 13' then
      raise exception 'TEST FAILED: repeated request id with another message made a second order or changed the message'; end if; t := t + 1;
    select count(*) into k from public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, v_r1);
    if k <> 1 or (select count(*) from public.orders where buyer_id = v_e) <> 1 then
      raise exception 'TEST FAILED: repeated request id without p_notes made a second order'; end if; t := t + 1;

    -- wrong notes are refused (and leave nothing behind)
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), '[]'::jsonb);
      raise exception 'TEST FAILED: p_notes as an array was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), '"text"'::jsonb);
      raise exception 'TEST FAILED: p_notes as a string was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), 'null'::jsonb);
      raise exception 'TEST FAILED: p_notes as JSON null was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), json_build_object(v_fx, 5)::jsonb);
      raise exception 'TEST FAILED: a note that is not text was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), json_build_object(v_fx, v_long)::jsonb);
      raise exception 'TEST FAILED: a note of 301 characters was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, gen_random_uuid(), json_build_object(v_fy, 'x')::jsonb);
      raise exception 'TEST FAILED: a note for a farm that is not in the cart was accepted';
    exception when invalid_parameter_value then t := t + 1; end;
    if (select count(*) from public.orders where buyer_id = v_e) <> 1 then
      raise exception 'TEST FAILED: refused notes left orders behind'; end if; t := t + 1;

    -- a note of exactly 300 characters, an empty and a null note, and SQL NULL as p_notes are fine
    select id into v_oy2 from public.place_orders(v_cart_y, json_build_object(v_fy, v_d)::jsonb, gen_random_uuid(),
      json_build_object(v_fy, repeat('y', 300))::jsonb);
    select id into v_oc from public.place_orders(v_cart_x, json_build_object(v_fx, v_d + 1)::jsonb, gen_random_uuid(), null::jsonb);
    if (select char_length(buyer_note) from public.orders where id = v_oy2) <> 300
       or (select buyer_note from public.orders where id = v_oc) is not null
       or (select buyer_email from public.orders where id = v_oc) is distinct from v_mail then
      raise exception 'TEST FAILED: 300-character note, or no note with SQL NULL'; end if; t := t + 1;
    select count(*) into k from public.place_orders(v_cart_x, json_build_object(v_fx, v_d + 2)::jsonb, gen_random_uuid(),
      json_build_object(v_fx, '   ')::jsonb);
    if (select count(*) from public.orders where buyer_id = v_e and buyer_note is not null and farm_id = v_fx) <> 1 then
      raise exception 'TEST FAILED: an empty note must count as no note'; end if; t := t + 1;

    -- the buyer cannot write the farm's reply or edit his own message or email afterwards
    begin update public.orders set buyer_note = 'izmijenjeno' where id = v_oe;
      raise exception 'TEST FAILED: buyer changed his message after ordering';
    exception when insufficient_privilege then t := t + 1; end;
    begin update public.orders set buyer_email = 'x@y.z' where id = v_oe;
      raise exception 'TEST FAILED: buyer changed the stored email';
    exception when insufficient_privilege then t := t + 1; end;
    begin update public.orders set seller_note = 'Hvala' where id = v_oe;
      raise exception 'TEST FAILED: buyer wrote the farm''s reply';
    exception when insufficient_privilege then t := t + 1; end;
    -- cancelling AND writing the reply in one update: only the trigger can stop this (the cancel itself is allowed)
    begin update public.orders set status = 'cancelled', seller_note = 'Hvala' where id = v_oe;
      raise exception 'TEST FAILED: buyer wrote the farm''s reply while cancelling';
    exception when insufficient_privilege then t := t + 1; end;
    if (select status from public.orders where id = v_oe) <> 'pending' or (select seller_note from public.orders where id = v_oe) is not null then
      raise exception 'TEST FAILED: the refused update changed the order'; end if; t := t + 1;
    update public.orders set status = 'cancelled' where id = v_oy2; get diagnostics k = row_count;
    if k <> 1 or (select seller_note from public.orders where id = v_oy2) is not null then
      raise exception 'TEST FAILED: buyer cancels own pending order (without a reply)'; end if; t := t + 1;

    -- seller Y: sees nothing of X's orders (no email, no message), but everything of own order
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_sy, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_sy::text, true);
    set local role authenticated;
    select count(*) into k from public.orders where farm_id = v_fx and (buyer_email is not null or buyer_note is not null);
    if k <> 0 then raise exception 'TEST FAILED: another seller sees emails or messages of farm X'; end if; t := t + 1;
    update public.orders set seller_note = 'x' where id = v_oe; get diagnostics k = row_count;
    if k <> 0 then raise exception 'TEST FAILED: another seller wrote a reply on farm X''s order'; end if; t := t + 1;
    update public.orders set status = 'confirmed' where id = v_oe; get diagnostics k = row_count;
    if k <> 0 then raise exception 'TEST FAILED: another seller changed the status of farm X''s order'; end if; t := t + 1;
    if (select buyer_email from public.orders where id = v_oy2) is distinct from v_mail
       or (select char_length(buyer_note) from public.orders where id = v_oy2) <> 300 then
      raise exception 'TEST FAILED: seller Y sees email and message of own order'; end if; t := t + 1;
    -- the order was cancelled by the buyer: the reply cannot be written any more (status does not change here)
    begin update public.orders set seller_note = 'Prekasno' where id = v_oy2;
      raise exception 'TEST FAILED: reply written on a cancelled order';
    exception when check_violation then t := t + 1; end;

    -- seller X: sees email and message, confirms with a reply, edits the reply, finishes
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_sx::text, true);
    set local role authenticated;
    if (select buyer_email from public.orders where id = v_oe) is distinct from v_mail
       or (select buyer_note from public.orders where id = v_oe) is distinct from 'Dolazimo između 10 i 13' then
      raise exception 'TEST FAILED: farm owner sees buyer email and message'; end if; t := t + 1;
    begin perform public.place_orders(v_cart_x, json_build_object(v_fx, v_d)::jsonb, null, json_build_object(v_fx, 'x')::jsonb);
      raise exception 'TEST FAILED: seller placed an order with a message';
    exception when insufficient_privilege then t := t + 1; end;
    update public.orders set status = 'confirmed', seller_note = '  Čekamo vas  ' where id = v_oe; get diagnostics k = row_count;
    if k <> 1 or (select seller_note from public.orders where id = v_oe) is distinct from 'Čekamo vas' then
      raise exception 'TEST FAILED: seller confirms and writes a reply (trimmed)'; end if; t := t + 1;
    update public.orders set seller_note = 'Čekamo vas do 13h' where id = v_oe; get diagnostics k = row_count;
    if k <> 1 then raise exception 'TEST FAILED: seller edits the reply while the status stays'; end if; t := t + 1;
    begin update public.orders set seller_note = v_long where id = v_oe;
      raise exception 'TEST FAILED: a reply of 301 characters was accepted';
    exception when check_violation then t := t + 1; end;
    begin update public.orders set buyer_note = 'x' where id = v_oe;
      raise exception 'TEST FAILED: seller changed the buyer''s message';
    exception when insufficient_privilege then t := t + 1; end;
    begin update public.orders set buyer_email = 'x@y.z' where id = v_oe;
      raise exception 'TEST FAILED: seller changed the buyer''s email';
    exception when insufficient_privilege then t := t + 1; end;
    update public.orders set seller_note = '   ' where id = v_oe; get diagnostics k = row_count;
    if k <> 1 or (select seller_note from public.orders where id = v_oe) is not null then
      raise exception 'TEST FAILED: an empty reply must clear the reply'; end if; t := t + 1;
    update public.orders set status = 'ready', seller_note = 'Spremno u 10h' where id = v_oe; get diagnostics k = row_count;
    if k <> 1 then raise exception 'TEST FAILED: seller marks ready with a reply'; end if; t := t + 1;
    update public.orders set status = 'picked_up', seller_note = 'Hvala!' where id = v_oe; get diagnostics k = row_count;
    if k <> 1 then raise exception 'TEST FAILED: seller marks picked up with the last reply'; end if; t := t + 1;
    -- finished: the reply is frozen even though the status does not change (reply check must come before the early exit)
    begin update public.orders set seller_note = 'Promjena' where id = v_oe;
      raise exception 'TEST FAILED: reply changed after the order was picked up';
    exception when check_violation then t := t + 1; end;
    begin update public.orders set status = 'ready' where id = v_oe;
      raise exception 'TEST FAILED: finished order reopened';
    exception when check_violation then t := t + 1; end;
    -- refusing with a reply works; afterwards the reply is frozen too
    update public.orders set status = 'cancelled', seller_note = 'Nemamo više' where id = v_oc; get diagnostics k = row_count;
    if k <> 1 then raise exception 'TEST FAILED: seller refuses with a reply'; end if; t := t + 1;
    begin update public.orders set seller_note = 'Ipak ima' where id = v_oc;
      raise exception 'TEST FAILED: reply changed after the farm refused';
    exception when check_violation then t := t + 1; end;

    -- the buyer sees the status and the reply
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_e, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_e::text, true);
    set local role authenticated;
    if (select status::text || '/' || seller_note from public.orders where id = v_oe) is distinct from 'picked_up/Hvala!'
       or (select seller_note from public.orders where id = v_oc) is distinct from 'Nemamo više' then
      raise exception 'TEST FAILED: buyer sees the status and the reply'; end if; t := t + 1;

    -- one product per picture (a repeated save cannot add a second row); another farm may use the same link
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_sx::text, true);
    set local role authenticated;
    insert into public.products (farm_id, name, category, price_cents, unit, photo_url)
      values (v_fx, 'Slika 1', 'honey', 100, 'kg', public.farm_images_base() || v_fx || '/product-1.jpg');
    begin insert into public.products (farm_id, name, category, price_cents, unit, photo_url)
      values (v_fx, 'Slika 1 opet', 'honey', 100, 'kg', public.farm_images_base() || v_fx || '/product-1.jpg');
      raise exception 'TEST FAILED: two products with the same picture on one farm';
    exception when unique_violation then t := t + 1; end;
    insert into public.products (farm_id, name, category, price_cents, unit) values (v_fx, 'Bez slike 1', 'honey', 100, 'kg');
    insert into public.products (farm_id, name, category, price_cents, unit) values (v_fx, 'Bez slike 2', 'honey', 100, 'kg');
    t := t + 1; -- products without a picture are not limited
    reset role;
    -- the index is per farm; since step 9d another farm cannot use this link at all (not even the admin)
    if (select indexdef from pg_indexes where schemaname = 'public' and indexname = 'products_farm_photo_uniq')
       not like '%(farm_id, photo_url)%' then raise exception 'TEST FAILED: the picture index must be per farm'; end if;
    begin insert into public.products (farm_id, name, category, price_cents, unit, photo_url)
      values (v_fy, 'Ista adresa, druga farma', 'honey', 100, 'kg', public.farm_images_base() || v_fx || '/product-1.jpg');
      raise exception 'TEST FAILED: a farm used the picture of another farm';
    exception when check_violation then t := t + 1; end;

    -- the catalog: one place_orders with four arguments, a trigger that is not security definer, column grants
    if (select count(*) from pg_proc where proname = 'place_orders' and pronamespace = 'public'::regnamespace) <> 1
       or (select pronargs from pg_proc where proname = 'place_orders' and pronamespace = 'public'::regnamespace) <> 4 then
      raise exception 'TEST FAILED: exactly one place_orders, with four arguments'; end if; t := t + 1;
    if (select prosecdef from pg_proc where proname = 'orders_enforce_status_path' and pronamespace = 'public'::regnamespace) then
      raise exception 'TEST FAILED: the status trigger must not be security definer'; end if; t := t + 1;
    if not has_column_privilege('authenticated', 'public.orders', 'seller_note', 'UPDATE')
       or has_column_privilege('authenticated', 'public.orders', 'buyer_note', 'UPDATE')
       or has_column_privilege('authenticated', 'public.orders', 'buyer_email', 'UPDATE')
       or has_column_privilege('anon', 'public.orders', 'seller_note', 'UPDATE')
       or has_function_privilege('anon', 'public.place_orders(jsonb, jsonb, uuid, jsonb)', 'EXECUTE') then
      raise exception 'TEST FAILED: column and function grants of step 9'; end if; t := t + 1;
  end;

  ---------------------------------------------------------------- step 9d: limits
  reset role;
  declare
    v_f uuid := gen_random_uuid();  -- buyer F (pending limit)
    v_g uuid := gen_random_uuid();  -- buyer G (daily limit)
    v_h uuid := gen_random_uuid();  -- buyer H (not affected by the others)
    v_long_name uuid := gen_random_uuid();
    v_long_mail uuid := gen_random_uuid();
    v_space uuid := gen_random_uuid();
    v_base text := public.farm_images_base();
    v_req1 uuid := gen_random_uuid();
    v_first_id uuid;
    v_id uuid;
    v_text text;
    k int;
    c int;
    v_cart_x jsonb := json_build_array(json_build_object('product_id', v_px, 'qty', 1))::jsonb;
    v_cart_xy jsonb := json_build_array(json_build_object('product_id', v_px, 'qty', 1), json_build_object('product_id', v_py, 'qty', 1))::jsonb;
    v_dx jsonb := json_build_object(v_fx, v_d)::jsonb;
    v_dxy jsonb := json_build_object(v_fx, v_d, v_fy, v_d)::jsonb;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values
      (v_f, 'f-' || v_f || '@test.invalid', '{"display_name":"Buyer F"}'),
      (v_g, 'g-' || v_g || '@test.invalid', '{"display_name":"Buyer G"}'),
      (v_h, 'h-' || v_h || '@test.invalid', '{"display_name":"Buyer H"}');

    ---- at most 10 pending orders
    perform set_config('request.jwt.claims', json_build_object('sub', v_f, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_f::text, true);
    set local role authenticated;
    select id into v_first_id from public.place_orders(v_cart_x, v_dx, v_req1);
    for k in 2..9 loop perform public.place_orders(v_cart_x, v_dx, gen_random_uuid()); end loop;
    -- a cart of two farms would make 11: refused as a whole
    begin perform public.place_orders(v_cart_xy, v_dxy, gen_random_uuid());
      raise exception 'TEST FAILED: a cart of two farms went over 10 pending orders';
    exception when raise_exception then if sqlerrm not like 'limit: pending%' then raise; end if; t := t + 1; end;
    if (select count(*) from public.orders where buyer_id = v_f) <> 9 then raise exception 'TEST FAILED: a refused cart left orders behind'; end if; t := t + 1;
    select count(*) into c from public.place_orders(v_cart_x, v_dx, gen_random_uuid());
    if c <> 1 then raise exception 'TEST FAILED: the 10th pending order must be allowed'; end if; t := t + 1;
    begin perform public.place_orders(v_cart_x, v_dx, gen_random_uuid());
      raise exception 'TEST FAILED: an 11th pending order was made';
    exception when raise_exception then if sqlerrm not like 'limit: pending%' then raise; end if; t := t + 1; end;
    begin perform public.place_orders(v_cart_x, v_dx);
      raise exception 'TEST FAILED: an 11th pending order without a request id';
    exception when raise_exception then if sqlerrm not like 'limit: pending%' then raise; end if; t := t + 1; end;
    -- a repeat of an earlier request still returns its orders
    if (select id from public.place_orders(v_cart_x, v_dx, v_req1)) is distinct from v_first_id then
      raise exception 'TEST FAILED: repeat at the pending limit did not return the first order'; end if; t := t + 1;
    if (select count(*) from public.orders where buyer_id = v_f) <> 10 then raise exception 'TEST FAILED: 10 orders expected'; end if; t := t + 1;
    -- a cancelled order frees a place
    update public.orders set status = 'cancelled' where id = v_first_id;
    select count(*) into c from public.place_orders(v_cart_x, v_dx, gen_random_uuid());
    if c <> 1 then raise exception 'TEST FAILED: ordering after a cancel'; end if; t := t + 1;
    -- the farm's answer frees one too
    reset role;
    update public.orders set status = 'confirmed' where id in (select id from public.orders where buyer_id = v_f and status = 'pending' limit 2);
    set local role authenticated;
    select count(*) into c from public.place_orders(v_cart_xy, v_dxy, gen_random_uuid());
    if c <> 2 then raise exception 'TEST FAILED: a cart of two farms that reaches exactly 10 pending'; end if; t := t + 1;

    ---- at most 30 orders in 24 hours, cancelled ones count
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_g, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_g::text, true);
    set local role authenticated;
    for k in 1..29 loop
      select id into v_id from public.place_orders(v_cart_x, v_dx, case when k = 1 then v_req1 else gen_random_uuid() end);
      if k = 1 then v_first_id := v_id; end if;
      update public.orders set status = 'cancelled' where id = v_id;
    end loop;
    begin perform public.place_orders(v_cart_xy, v_dxy, gen_random_uuid());
      raise exception 'TEST FAILED: a cart of two farms went over 30 orders a day';
    exception when raise_exception then if sqlerrm not like 'limit: daily%' then raise; end if; t := t + 1; end;
    select id into v_id from public.place_orders(v_cart_x, v_dx, gen_random_uuid());
    if v_id is null then raise exception 'TEST FAILED: the 30th order of the day must be allowed'; end if; t := t + 1;
    update public.orders set status = 'cancelled' where id = v_id;
    begin perform public.place_orders(v_cart_x, v_dx, gen_random_uuid());
      raise exception 'TEST FAILED: a 31st order in 24 hours';
    exception when raise_exception then if sqlerrm not like 'limit: daily%' then raise; end if; t := t + 1; end;
    if (select id from public.place_orders(v_cart_x, v_dx, v_req1)) is distinct from v_first_id then
      raise exception 'TEST FAILED: repeat at the daily limit did not return the first order'; end if; t := t + 1;
    -- one second younger than 24 hours still counts, exactly 24 hours does not
    reset role;
    update public.orders set created_at = now() - interval '24 hours' + interval '1 second' where id = v_first_id;
    set local role authenticated;
    begin perform public.place_orders(v_cart_x, v_dx, gen_random_uuid());
      raise exception 'TEST FAILED: an order younger than 24 hours was not counted';
    exception when raise_exception then if sqlerrm not like 'limit: daily%' then raise; end if; t := t + 1; end;
    reset role;
    update public.orders set created_at = now() - interval '24 hours' where id = v_first_id;
    set local role authenticated;
    select count(*) into c from public.place_orders(v_cart_x, v_dx, gen_random_uuid());
    if c <> 1 then raise exception 'TEST FAILED: an order 24 hours old must not count'; end if; t := t + 1;
    -- the limits are per buyer
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_h, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_h::text, true);
    set local role authenticated;
    select count(*) into c from public.place_orders(v_cart_xy, v_dxy, gen_random_uuid());
    if c <> 2 then raise exception 'TEST FAILED: another buyer is not affected'; end if; t := t + 1;

    ---- longest texts: exactly at the limit and one over (letters with accents count as one)
    update public.profiles set display_name = repeat('č', 60) where id = v_h;
    t := t + 1;
    begin update public.profiles set display_name = repeat('č', 61) where id = v_h;
      raise exception 'TEST FAILED: a name of 61 characters';
    exception when check_violation then t := t + 1; end;

    reset role;
    insert into auth.users (id, email, raw_user_meta_data) values
      (v_long_name, 'n-' || v_long_name || '@test.invalid', json_build_object('display_name', repeat('Š', 200))::jsonb),
      (v_long_mail, repeat('m', 100) || v_long_mail || '@test.invalid', '{}'),
      (v_space, 's-' || v_space || '@test.invalid', json_build_object('display_name', repeat('a', 59) || ' bcd')::jsonb);
    if (select display_name from public.profiles where id = v_long_name) is distinct from repeat('Š', 60) then
      raise exception 'TEST FAILED: a long name at sign-up must be cut to 60'; end if; t := t + 1;
    if (select display_name from public.profiles where id = v_long_mail) is distinct from repeat('m', 60) then
      raise exception 'TEST FAILED: a long email name at sign-up must be cut to 60'; end if; t := t + 1;
    if (select display_name from public.profiles where id = v_space) is distinct from repeat('a', 59) then
      raise exception 'TEST FAILED: no space left at the end of a cut name'; end if; t := t + 1;

    perform set_config('request.jwt.claims', json_build_object('sub', v_sx, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_sx::text, true);
    set local role authenticated;
    update public.farms set name = repeat('a', 60), town = repeat('b', 60), pickup_address = repeat('c', 120),
      pickup_hours = repeat('d', 60), description = repeat('e', 1000) where id = v_fx;
    get diagnostics c = row_count;
    if c <> 1 then raise exception 'TEST FAILED: farm texts of exactly the longest length'; end if; t := t + 1;
    foreach v_text in array array['name:61', 'town:61', 'pickup_address:121', 'pickup_hours:61', 'description:1001'] loop
      begin
        execute format('update public.farms set %I = repeat(''x'', %s) where id = %L', split_part(v_text, ':', 1), split_part(v_text, ':', 2), v_fx);
        raise exception 'TEST FAILED: too long farm text accepted (%)', v_text;
      exception when check_violation then t := t + 1; end;
    end loop;
    update public.products set name = repeat('n', 60), unit = repeat('u', 40) where id = v_px;
    get diagnostics c = row_count;
    if c <> 1 then raise exception 'TEST FAILED: product texts of exactly the longest length'; end if; t := t + 1;
    begin update public.products set name = repeat('n', 61) where id = v_px;
      raise exception 'TEST FAILED: product name of 61';
    exception when check_violation then t := t + 1; end;
    begin update public.products set unit = repeat('u', 41) where id = v_px;
      raise exception 'TEST FAILED: unit of 41';
    exception when check_violation then t := t + 1; end;

    ---- picture links: empty, or our bucket and the folder of this farm
    update public.farms set logo_url = v_base || v_fx || '/logo-a1.jpg', cover_url = v_base || v_fx || '/cover-a_1.webp' where id = v_fx;
    update public.products set photo_url = v_base || v_fx || '/product-a1.png' where id = v_px;
    t := t + 1;
    update public.farms set logo_url = '', cover_url = null where id = v_fx;
    update public.products set photo_url = null where id = v_px;
    t := t + 1;
    foreach v_text in array array[
      'https://evil.example/logo.jpg',
      'https://evil.example/storage/v1/object/public/farm-images/' || v_fx || '/logo.jpg',
      replace(v_base, '.supabase.co', '.supabase.co.evil.example') || v_fx || '/logo.jpg',
      overlay(v_base placing 'z' from 9 for 1) || v_fx || '/logo.jpg', -- another project: same length, same path
      v_base || v_fy || '/logo.jpg',
      v_base || v_fx || '/../' || v_fy || '/logo.jpg',
      v_base || v_fx || '/..',
      v_base || v_fx || '/%2e%2e%2f' || v_fy || '%2flogo.jpg',
      v_base || v_fx || '/sub/logo.jpg',
      v_base || v_fx || '/logo.jpg?x=1',
      v_base || v_fx || '/logo.svg',
      v_base || v_fx || '/',
      replace(v_base, '/farm-images/', '/other-bucket/') || v_fx || '/logo.jpg',
      ' ' || v_base || v_fx || '/logo.jpg',
      v_base || v_fx || '/logo.jpg' || chr(10)
    ] loop
      begin update public.farms set logo_url = v_text where id = v_fx;
        raise exception 'TEST FAILED: logo link accepted: %', v_text;
      exception when check_violation then t := t + 1; end;
    end loop;
    begin update public.farms set cover_url = v_base || v_fy || '/cover.jpg' where id = v_fx;
      raise exception 'TEST FAILED: cover from another farm';
    exception when check_violation then t := t + 1; end;
    begin update public.products set photo_url = v_base || v_fy || '/product.jpg' where id = v_px;
      raise exception 'TEST FAILED: product picture from another farm';
    exception when check_violation then t := t + 1; end;
    begin insert into public.products (farm_id, name, category, price_cents, unit, photo_url)
      values (v_fx, 'Tuđi link', 'honey', 100, 'kg', 'https://evil.example/a.jpg');
      raise exception 'TEST FAILED: product added with a foreign link';
    exception when check_violation then t := t + 1; end;

    ---- at most 100 products per farm
    update public.products set photo_url = v_base || v_fx || '/product-limit.jpg' where id = v_px;
    select count(*) into c from public.products where farm_id = v_fx;
    insert into public.products (farm_id, name, category, price_cents, unit)
      select v_fx, 'Punjenje ' || g, 'honey', 100, 'kg' from generate_series(1, 99 - c) g;
    insert into public.products (farm_id, name, category, price_cents, unit) values (v_fx, 'Stoti', 'honey', 100, 'kg');
    if (select count(*) from public.products where farm_id = v_fx) <> 100 then raise exception 'TEST FAILED: the 100th product must be allowed'; end if; t := t + 1;
    begin insert into public.products (farm_id, name, category, price_cents, unit) values (v_fx, '101.', 'honey', 100, 'kg');
      raise exception 'TEST FAILED: a 101st product';
    exception when raise_exception then if sqlerrm not like 'limit: products%' then raise; end if; t := t + 1; end;
    -- a repeated save of an existing product is still "already there", not "limit"
    begin insert into public.products (farm_id, name, category, price_cents, unit, photo_url)
      values (v_fx, 'Ponovo', 'honey', 100, 'kg', v_base || v_fx || '/product-limit.jpg');
      raise exception 'TEST FAILED: duplicate picture accepted at the limit';
    exception when unique_violation then t := t + 1; end;
    update public.products set price_cents = 777, in_stock = false where id = v_px; get diagnostics c = row_count;
    if c <> 1 then raise exception 'TEST FAILED: editing at the product limit'; end if; t := t + 1;
    delete from public.products where farm_id = v_fx and name = 'Stoti'; get diagnostics c = row_count;
    if c <> 1 then raise exception 'TEST FAILED: deleting at the product limit'; end if; t := t + 1;
    begin insert into public.products (farm_id, name, category, price_cents, unit)
      select v_fx, 'Dva odjednom ' || g, 'honey', 100, 'kg' from generate_series(1, 2) g;
      raise exception 'TEST FAILED: one insert of two rows went over 100';
    exception when raise_exception then if sqlerrm not like 'limit: products%' then raise; end if; t := t + 1; end;
    insert into public.products (farm_id, name, category, price_cents, unit) values (v_fx, 'Opet stoti', 'honey', 100, 'kg');
    t := t + 1;

    ---- at most 150 pictures per farm
    select count(*) into c from storage.objects where bucket_id = 'farm-images' and starts_with(name, v_fx || '/');
    insert into storage.objects (bucket_id, name) select 'farm-images', v_fx || '/fill-' || g || '.jpg' from generate_series(1, 149 - c) g;
    insert into storage.objects (bucket_id, name) values ('farm-images', v_fx || '/the-150th.jpg');
    if (select count(*) from storage.objects where bucket_id = 'farm-images' and starts_with(name, v_fx || '/')) <> 150 then
      raise exception 'TEST FAILED: the 150th picture must be allowed'; end if; t := t + 1;
    begin insert into storage.objects (bucket_id, name) values ('farm-images', v_fx || '/the-151st.jpg');
      raise exception 'TEST FAILED: a 151st picture';
    exception when raise_exception then if sqlerrm not like 'limit: pictures%' then raise; end if; t := t + 1; end;
    begin insert into storage.objects (bucket_id, name) values ('farm-images', v_fx || '/deeper/file.jpg');
      raise exception 'TEST FAILED: a picture in a subfolder went over the limit';
    exception when raise_exception then if sqlerrm not like 'limit: pictures%' then raise; end if; t := t + 1; end;
    delete from storage.objects where name = v_fx || '/the-150th.jpg'; get diagnostics c = row_count;
    if c <> 1 then raise exception 'TEST FAILED: deleting at the picture limit'; end if; t := t + 1;
    insert into storage.objects (bucket_id, name) values ('farm-images', v_fx || '/again.jpg');
    t := t + 1;

    -- another farm has its own count
    reset role;
    perform set_config('request.jwt.claims', json_build_object('sub', v_sy, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', v_sy::text, true);
    set local role authenticated;
    insert into public.products (farm_id, name, category, price_cents, unit) values (v_fy, 'Y dalje', 'honey', 100, 'kg');
    insert into storage.objects (bucket_id, name) values ('farm-images', v_fy || '/still-fine.jpg');
    t := t + 1;
  end;

  reset role;
  raise exception 'RLS_TESTS_PASSED: % checks (all fixtures rolled back)', t;
end
$test$;
