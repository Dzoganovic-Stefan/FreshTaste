-- FreshTaste step 7a/7: farm approval, safer place_orders, image bucket.
-- Existing migrations are not changed; this one only adds to them.
--
--   1. farms.approved: a new farm is hidden from everyone but its owner until the admin approves it
--      (in the Supabase dashboard). Sellers cannot set the column: it is not in their column grants.
--   2. place_orders: rejects seller accounts, rejects products of farms that are not approved, and
--      a repeated call with the same request_id returns the first orders instead of creating new ones.
--   3. Storage bucket `farm-images`: public to read, JPG/PNG/WebP only, 2 MB per file; only the
--      owner of a farm can add or delete files in that farm's folder (<farm_id>/...).
--
-- IMPORTANT: step 2 drops the old place_orders(jsonb, jsonb). The app on `main` calls that function
-- and cannot order after this migration is applied. Apply it only together with the app from
-- branch step-7-seller-products.

-- 1. Farm approval ------------------------------------------------------------------------------
alter table public.farms add column approved boolean not null default false;

-- Demo farms (no owner) stay visible, so the app is not empty before the pilot.
update public.farms set approved = true where owner_id is null;

-- No grant for `approved` is added: authenticated users can neither insert nor update it
-- (the grants in 20261212120100_rls.sql list their columns one by one). The dashboard
-- (postgres / service_role) can.

drop policy farms_select on public.farms;
create policy farms_select on public.farms for select to anon, authenticated
  using (approved or owner_id = (select auth.uid()));

drop policy products_select on public.products;
create policy products_select on public.products for select to anon, authenticated
  using (
    exists (
      select 1 from public.farms f
      where f.id = products.farm_id and (f.approved or f.owner_id = (select auth.uid()))
    )
  );

-- farms_select now has a real condition. Postgres then refuses the old farms_insert policy, which
-- read `profiles`, whose policy reads `orders` and `farms` again ("infinite recursion in policy").
-- A small helper that reads the role without row security breaks the loop.
create function public.is_seller()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'seller')
$$;

revoke all on function public.is_seller() from public, anon;
grant execute on function public.is_seller() to authenticated;

drop policy farms_insert on public.farms;
create policy farms_insert on public.farms for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_seller());

-- 2. place_orders -------------------------------------------------------------------------------
-- request_id: made by the app once per checkout attempt (same cart, same pickup dates).
-- request_hash: fingerprint of that cart, so a reused id with a different cart is refused.
alter table public.orders add column request_id uuid;
alter table public.orders add column request_hash text;
create unique index orders_request_uniq on public.orders (buyer_id, request_id, farm_id)
  where request_id is not null;

drop function public.place_orders(jsonb, jsonb);

-- p_lines:         [{"product_id": "<uuid>", "qty": 2}, ...]
-- p_pickup_dates:  {"<farm_id>": "2026-12-19", ...}   (one date per farm in the cart)
-- p_request_id:    optional; repeat the call with the same id to get the same orders back.
create function public.place_orders(p_lines jsonb, p_pickup_dates jsonb, p_request_id uuid default null)
returns setof public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_role public.user_role;
  v_now timestamp := now() at time zone 'Europe/Podgorica';
  v_today date := (now() at time zone 'Europe/Podgorica')::date;
  v_farm public.farms;
  v_date date;
  v_order public.orders;
  v_bad boolean;
  v_hash text;
  v_old_hash text;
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
       or (e ->> 'qty')::int not between 1 and 99
  ) then
    raise exception 'invalid cart line (qty must be 1-99)' using errcode = '22023';
  end if;

  -- Same request again (lost response, app restart): return the orders made the first time.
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
    -- two identical calls at the same moment wait for each other here
    perform pg_advisory_xact_lock(hashtextextended(v_uid::text || p_request_id::text, 0));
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

    insert into public.orders (buyer_id, farm_id, buyer_name, pickup_date, request_id, request_hash)
    values (v_uid, v_farm.id, coalesce(nullif(v_name, ''), 'Kupac'), v_date, p_request_id, v_hash)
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

revoke all on function public.place_orders(jsonb, jsonb, uuid) from public, anon;
grant execute on function public.place_orders(jsonb, jsonb, uuid) to authenticated;

-- 3. Image bucket -------------------------------------------------------------------------------
-- Public bucket: anyone with the link can view a picture (no login needed to browse farms).
-- The server itself refuses other file types and files over 2 MB (2097152 bytes).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('farm-images', 'farm-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Only the owner of farm <id> works in folder "<id>/". There is no update policy on purpose:
-- a picture is replaced by uploading a new file and deleting the old one.
-- `objects.name` is written in full on purpose: a bare `name` would mean farms.name inside the subquery.
-- Comparison is done as text, so a badly named path is refused instead of raising a cast error.
create policy farm_images_select on storage.objects for select to authenticated
  using (
    bucket_id = 'farm-images'
    and exists (
      select 1 from public.farms f
      where f.owner_id = (select auth.uid()) and f.id::text = (storage.foldername(objects.name))[1]
    )
  );

create policy farm_images_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'farm-images'
    and exists (
      select 1 from public.farms f
      where f.owner_id = (select auth.uid()) and f.id::text = (storage.foldername(objects.name))[1]
    )
  );

create policy farm_images_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'farm-images'
    and exists (
      select 1 from public.farms f
      where f.owner_id = (select auth.uid()) and f.id::text = (storage.foldername(objects.name))[1]
    )
  );
