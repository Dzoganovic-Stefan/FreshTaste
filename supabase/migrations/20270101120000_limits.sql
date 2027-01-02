-- FreshTaste step 9d: limits in the database. Existing migrations are not changed; this one adds to them.
--
--   1. place_orders: at most 10 pending orders per buyer and at most 30 made in the last 24 hours.
--   2. Longest texts: farm name, town, product name 60; address 120; unit 40; display name 60;
--      pickup hours 60; farm description 1000. A long name at sign-up is cut, not refused.
--   3. logo_url, cover_url, photo_url: empty, or a picture of the bucket farm-images in that farm's folder.
--   4. At most 100 products and 150 pictures per farm.
--
-- The app on `main` keeps working after this migration (same arguments of place_orders, same columns).
-- It shows its general "not sent / not saved" text when a limit is hit.
--
-- NOT YET APPLIED to the real project. Applying needs Stefan's OK.
--
-- BEFORE applying, run these read-only queries. Parts 2 and 3 FAIL if the first or the second returns
-- a row. Rows from the third to the fifth do not stop the migration, but that farm or buyer can add
-- nothing more until it is under the limit.
--
--   -- 1) texts that are too long (must return no rows)
--   select 'farms.name' as what, id::text, char_length(name) as len from public.farms where char_length(name) > 60
--   union all select 'farms.town', id::text, char_length(town) from public.farms where char_length(town) > 60
--   union all select 'farms.pickup_address', id::text, char_length(pickup_address) from public.farms where char_length(pickup_address) > 120
--   union all select 'farms.pickup_hours', id::text, char_length(pickup_hours) from public.farms where char_length(pickup_hours) > 60
--   union all select 'farms.description', id::text, char_length(description) from public.farms where char_length(description) > 1000
--   union all select 'products.name', id::text, char_length(name) from public.products where char_length(name) > 60
--   union all select 'products.unit', id::text, char_length(unit) from public.products where char_length(unit) > 40
--   union all select 'profiles.display_name', id::text, char_length(display_name) from public.profiles where char_length(display_name) > 60;
--
--   -- 2) picture links that are not our bucket and that farm's folder (must return no rows)
--   select t.what, t.id, t.url
--   from (
--     select 'farms.logo_url' as what, id::text as id, id as farm_id, logo_url as url from public.farms
--     union all select 'farms.cover_url', id::text, id, cover_url from public.farms
--     union all select 'products.photo_url', id::text, farm_id, photo_url from public.products
--   ) t
--   where t.url <> ''
--     and t.url !~ ('^https://wuxqhsvzymstgjuloofy\.supabase\.co/storage/v1/object/public/farm-images/'
--                   || t.farm_id::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$');
--
--   -- 3) farms with more than 100 products
--   select farm_id, count(*) from public.products group by 1 having count(*) > 100;
--
--   -- 4) farm folders with more than 150 pictures
--   select split_part(name, '/', 1) as farm, count(*) from storage.objects
--   where bucket_id = 'farm-images' group by 1 having count(*) > 150;
--
--   -- 5) buyers who are already over a limit of orders
--   select buyer_id, count(*) filter (where status = 'pending') as pending,
--          count(*) filter (where created_at > now() - interval '24 hours') as last_24h
--   from public.orders where buyer_id is not null group by 1
--   having count(*) filter (where status = 'pending') > 10
--       or count(*) filter (where created_at > now() - interval '24 hours') > 30;

-- 1. Orders per buyer -------------------------------------------------------------------------------
-- The same function as in 20261230120000 with the same four arguments. What is new: the lock is per
-- buyer (it was per request), and the two limits before the orders are written.
create or replace function public.place_orders(
  p_lines jsonb,
  p_pickup_dates jsonb,
  p_request_id uuid default null,
  p_notes jsonb default '{}'::jsonb
)
returns setof public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_email text;
  v_role public.user_role;
  v_now timestamp := now() at time zone 'Europe/Podgorica';
  v_today date := (now() at time zone 'Europe/Podgorica')::date;
  v_farm public.farms;
  v_date date;
  v_note text;
  v_order public.orders;
  v_bad boolean;
  v_hash text;
  v_old_hash text;
  v_new int;     -- orders this cart would make (one per farm)
  v_pending int; -- the buyer's orders that still wait for a farm
  v_day int;     -- the buyer's orders of the last 24 hours, cancelled ones too
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select p.display_name, p.role into v_name, v_role from public.profiles p where p.id = v_uid;
  if not found then
    raise exception 'profile missing' using errcode = '28000';
  end if;
  if v_role = 'seller' then
    raise exception 'sellers cannot place orders' using errcode = '42501';
  end if;
  -- the email always comes from the account, never from the caller
  select u.email into v_email from auth.users u where u.id = v_uid;

  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'invalid cart' using errcode = '22023';
  end if;
  if jsonb_typeof(p_pickup_dates) is distinct from 'object' then
    raise exception 'invalid pickup dates' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) e
    where jsonb_typeof(e) <> 'object'
       or (e ->> 'product_id') is null
       or (e ->> 'qty') is null
       or case when (e ->> 'qty') ~ '^[0-9]{1,2}$' then (e ->> 'qty')::int not between 1 and 99 else true end
  ) then
    raise exception 'invalid cart line (qty must be 1-99)' using errcode = '22023';
  end if;

  -- notes: an object, in its own statement, before anything iterates over it
  if p_notes is null then
    p_notes := '{}'::jsonb;
  end if;
  if jsonb_typeof(p_notes) is distinct from 'object' then
    raise exception 'invalid notes' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each(p_notes) n where jsonb_typeof(n.value) not in ('string', 'null')) then
    raise exception 'invalid notes' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each_text(p_notes) n where char_length(btrim(n.value)) > 300) then
    raise exception 'note too long (at most 300 characters)' using errcode = '22023';
  end if;

  -- One checkout at a time per buyer: a second call waits here until the first one is committed, and
  -- then counts its orders. This also makes two calls with the same request_id wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('place_orders:' || v_uid::text, 0));

  -- Same request again (lost response, app restart): return the orders made the first time.
  -- This comes BEFORE the limits: a repeat makes nothing new.
  -- The fingerprint covers products, quantities and pickup dates, NOT the notes.
  if p_request_id is not null then
    v_hash := md5(
      (
        select coalesce(jsonb_agg(jsonb_build_array(l.product_id, l.qty) order by l.product_id), '[]'::jsonb)
        from (
          select e ->> 'product_id' as product_id, sum((e ->> 'qty')::int) as qty
          from jsonb_array_elements(p_lines) e group by 1
        ) l
      )::text || p_pickup_dates::text
    );
    select o.request_hash into v_old_hash
    from public.orders o where o.buyer_id = v_uid and o.request_id = p_request_id limit 1;
    if found then
      if v_old_hash is distinct from v_hash then
        raise exception 'request id was used for a different cart' using errcode = '22023';
      end if;
      return query
        select o.* from public.orders o
        where o.buyer_id = v_uid and o.request_id = p_request_id
        order by o.farm_id;
      return;
    end if;
  end if;

  -- every product must exist, be in stock and belong to an approved farm;
  -- merged quantity per product must stay <= 99
  select true into v_bad
  from (
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::int) as qty
    from jsonb_array_elements(p_lines) e group by 1
  ) l
  left join public.products p on p.id = l.product_id
  left join public.farms f on f.id = p.farm_id
  where p.id is null or not p.in_stock or f.approved is not true or l.qty > 99
  limit 1;
  if v_bad then
    raise exception 'product unavailable' using errcode = 'P0001';
  end if;

  -- a note may only be for a farm that is in the cart
  if exists (
    select 1 from jsonb_object_keys(p_notes) k
    where k not in (
      select p.farm_id::text
      from public.products p
      where p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_lines) e)
    )
  ) then
    raise exception 'invalid notes (a note for a farm that is not in the cart)' using errcode = '22023';
  end if;

  -- limits per buyer, counting the orders this cart is about to make
  select count(distinct p.farm_id) into v_new
  from public.products p
  where p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_lines) e);
  select count(*) filter (where o.status = 'pending'),
         count(*) filter (where o.created_at > now() - interval '24 hours')
    into v_pending, v_day
  from public.orders o
  where o.buyer_id = v_uid;
  if v_pending + v_new > 10 then
    raise exception 'limit: pending orders (at most 10)' using errcode = 'P0001';
  end if;
  if v_day + v_new > 30 then
    raise exception 'limit: daily orders (at most 30 in 24 hours)' using errcode = 'P0001';
  end if;

  for v_farm in
    select f.*
    from public.farms f
    where f.id in (
      select p.farm_id
      from public.products p
      where p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_lines) e)
    )
    order by f.id
  loop
    begin
      v_date := (p_pickup_dates ->> v_farm.id::text)::date;
    exception when others then
      v_date := null;
    end;
    if v_date is null then
      raise exception 'pickup date missing or invalid for farm %', v_farm.name using errcode = '22023';
    end if;
    if v_date < v_today
       or v_date > v_today + 21
       or not (extract(dow from v_date)::smallint = any (v_farm.pickup_days))
       or (v_date = v_today and extract(hour from v_now) >= v_farm.pickup_to_hour - 1) then
      raise exception 'pickup date not available for farm %', v_farm.name using errcode = '22023';
    end if;

    v_note := nullif(btrim(p_notes ->> v_farm.id::text), ''); -- empty = no message

    insert into public.orders (buyer_id, farm_id, buyer_name, buyer_email, buyer_note, pickup_date, request_id, request_hash)
    values (v_uid, v_farm.id, coalesce(nullif(v_name, ''), 'Kupac'), v_email, v_note, v_date, p_request_id, v_hash)
    returning * into v_order;

    insert into public.order_items (order_id, product_id, name, unit, price_cents, qty)
    select v_order.id, p.id, p.name, p.unit, p.price_cents, l.qty
    from (
      select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::int)::int as qty
      from jsonb_array_elements(p_lines) e group by 1
    ) l
    join public.products p on p.id = l.product_id
    where p.farm_id = v_farm.id;

    update public.orders o
    set total_cents = (select sum(i.price_cents * i.qty) from public.order_items i where i.order_id = v_order.id)
    where o.id = v_order.id
    returning * into v_order;

    return next v_order;
  end loop;
  return;
end;
$$;

-- 2. Longest texts ----------------------------------------------------------------------------------
-- The same numbers are in the app (src/data/limits.ts).
alter table public.farms add constraint farms_name_len check (char_length(name) <= 60);
alter table public.farms add constraint farms_town_len check (char_length(town) <= 60);
alter table public.farms add constraint farms_address_len check (char_length(pickup_address) <= 120);
alter table public.farms add constraint farms_hours_len check (char_length(pickup_hours) <= 60);
alter table public.farms add constraint farms_description_len check (char_length(description) <= 1000);
alter table public.products add constraint products_name_len check (char_length(name) <= 60);
alter table public.products add constraint products_unit_len check (char_length(unit) <= 40);
alter table public.profiles add constraint profiles_display_name_len check (char_length(display_name) <= 60);

-- Same sign-up hook as before; the name is cut to 60 characters, so a long one never stops a sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, display_name)
  values (
    new.id,
    case when new.raw_user_meta_data ->> 'role' = 'seller' then 'seller'::public.user_role else 'buyer'::public.user_role end,
    btrim(left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Kupac'
    ), 60))
  );
  return new;
end;
$$;

-- 3. Picture links ----------------------------------------------------------------------------------
-- The public address of the bucket of THIS project. Another environment (a second project, the local
-- CLI stack) replaces this one function.
create function public.farm_images_base()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'https://wuxqhsvzymstgjuloofy.supabase.co/storage/v1/object/public/farm-images/'::text
$$;

-- Empty, or <base><farm id>/<one file name>. No further "/", "..", "?", "#" or "%".
create function public.is_farm_picture(url text, farm uuid)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select url is null
      or url = ''
      or (
        starts_with(url, public.farm_images_base() || farm::text || '/')
        and substr(url, length(public.farm_images_base() || farm::text || '/') + 1)
            ~ '^[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$'
      )
$$;

alter table public.farms add constraint farms_logo_url_ours check (public.is_farm_picture(logo_url, id));
alter table public.farms add constraint farms_cover_url_ours check (public.is_farm_picture(cover_url, id));
alter table public.products add constraint products_photo_url_ours check (public.is_farm_picture(photo_url, farm_id));

-- 4. Products and pictures per farm -----------------------------------------------------------------
-- BEFORE INSERT only: editing and deleting are never counted. The lock makes two inserts into the same
-- farm count one after the other. security definer: the count must not depend on who may see the rows.
create function public.products_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('farm_products:' || new.farm_id::text, 0));
  -- A repeated save of a product that exists: let the unique index say so (the app then edits that row).
  if new.photo_url is not null and exists (
    select 1 from public.products p where p.farm_id = new.farm_id and p.photo_url = new.photo_url
  ) then
    return new;
  end if;
  if (select count(*) from public.products p where p.farm_id = new.farm_id) >= 100 then
    raise exception 'limit: products per farm (at most 100)' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.products_enforce_limit() from public, anon, authenticated;

create trigger products_enforce_limit
  before insert on public.products
  for each row execute function public.products_enforce_limit();

-- A trigger and not only a policy: the Storage API may write the row with more rights than the seller.
create function public.farm_images_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder text := split_part(new.name, '/', 1);
begin
  if new.bucket_id <> 'farm-images' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('farm_images:' || v_folder, 0));
  -- writing a file that already has a row adds no picture
  if exists (select 1 from storage.objects o where o.bucket_id = new.bucket_id and o.name = new.name) then
    return new;
  end if;
  if (
    select count(*) from storage.objects o
    where o.bucket_id = 'farm-images' and starts_with(o.name, v_folder || '/')
  ) >= 150 then
    raise exception 'limit: pictures per farm (at most 150)' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.farm_images_enforce_limit() from public, anon, authenticated;

create trigger farm_images_enforce_limit
  before insert on storage.objects
  for each row execute function public.farm_images_enforce_limit();
