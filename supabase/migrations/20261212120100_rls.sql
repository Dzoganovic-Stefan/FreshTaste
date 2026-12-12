-- FreshTaste: grants, Row Level Security and order placement.
--
-- Rules:
--   * farms and products are readable by everyone (browsing works without login); only the farm owner writes.
--   * a buyer sees their own orders; a farm sees the orders addressed to it.
--   * clients can NOT insert orders. They call place_orders(), which reads prices from `products`,
--     so a client can never choose its own price or total.
--   * a seller can change only orders.status, and only along the allowed path.

alter table public.profiles enable row level security;
alter table public.farms enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Grants: start from nothing, then give exactly what the app needs (column-level where it matters).
revoke all on all tables in schema public from anon, authenticated;

grant select on public.farms, public.products to anon, authenticated;
grant select on public.profiles, public.orders, public.order_items to authenticated;

grant update (display_name) on public.profiles to authenticated; -- role cannot be changed

grant insert (owner_id, name, town, lat, lng, logo_url, cover_url, description, pickup_address,
              pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
  on public.farms to authenticated;
grant update (name, town, lat, lng, logo_url, cover_url, description, pickup_address,
              pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
  on public.farms to authenticated; -- owner_id cannot be changed
grant delete on public.farms to authenticated;

grant insert (farm_id, name, category, price_cents, unit, photo_url, in_stock)
  on public.products to authenticated;
grant update (name, category, price_cents, unit, photo_url, in_stock) on public.products to authenticated;
grant delete on public.products to authenticated;

grant update (status) on public.orders to authenticated; -- totals, buyer and farm never change

-- profiles ------------------------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists ( -- a seller sees the name of buyers who ordered from their farm
      select 1
      from public.orders o
      join public.farms f on f.id = o.farm_id
      where o.buyer_id = profiles.id and f.owner_id = (select auth.uid())
    )
  );

create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- farms ---------------------------------------------------------------------------------------
create policy farms_select on public.farms for select to anon, authenticated using (true);

create policy farms_insert on public.farms for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'seller')
  );

create policy farms_update on public.farms for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy farms_delete on public.farms for delete to authenticated
  using (owner_id = (select auth.uid()));

-- products ------------------------------------------------------------------------------------
create policy products_select on public.products for select to anon, authenticated using (true);

create policy products_insert on public.products for insert to authenticated
  with check (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));

create policy products_update on public.products for update to authenticated
  using (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));

create policy products_delete on public.products for delete to authenticated
  using (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));

-- orders --------------------------------------------------------------------------------------
create policy orders_select on public.orders for select to authenticated
  using (
    buyer_id = (select auth.uid())
    or exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid()))
  );

-- Farm owner updates (only `status` is grantable; the path is enforced by the trigger below).
create policy orders_update_seller on public.orders for update to authenticated
  using (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.farms f where f.id = farm_id and f.owner_id = (select auth.uid())));

-- Buyer may only cancel their own order while it is still pending.
create policy orders_update_buyer on public.orders for update to authenticated
  using (buyer_id = (select auth.uid()) and status = 'pending')
  with check (buyer_id = (select auth.uid()) and status = 'cancelled');

create function public.orders_enforce_status_path()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_seller boolean;
  v_ok boolean;
begin
  if new.status = old.status then
    return new;
  end if;
  -- Only API roles are restricted; migrations / dashboard (postgres, service_role) are not.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  v_is_seller := exists (
    select 1 from public.farms f where f.id = old.farm_id and f.owner_id = v_uid
  );

  if v_is_seller then
    v_ok := case old.status
      when 'pending' then new.status in ('confirmed', 'cancelled')
      when 'confirmed' then new.status in ('ready', 'cancelled')
      when 'ready' then new.status in ('picked_up', 'cancelled')
      else false
    end;
  elsif old.buyer_id = v_uid then
    v_ok := old.status = 'pending' and new.status = 'cancelled';
  else
    v_ok := false;
  end if;

  if not v_ok then
    raise exception 'invalid order status change: % -> %', old.status, new.status
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger orders_enforce_status_path
  before update on public.orders
  for each row execute function public.orders_enforce_status_path();

-- order_items: visible exactly when the parent order is visible (orders RLS applies in the subquery).
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id));

-- place_orders ----------------------------------------------------------------------------------
-- p_lines:         [{"product_id": "<uuid>", "qty": 2}, ...]
-- p_pickup_dates:  {"<farm_id>": "2026-12-19", ...}   (one date per farm in the cart)
-- Creates one pending order per farm, atomically (all or nothing). Prices come from `products`.
create function public.place_orders(p_lines jsonb, p_pickup_dates jsonb)
returns setof public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text;
  v_now timestamp := now() at time zone 'Europe/Podgorica';
  v_today date := (now() at time zone 'Europe/Podgorica')::date;
  v_farm public.farms;
  v_date date;
  v_order public.orders;
  v_bad boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select p.display_name into v_name from public.profiles p where p.id = v_uid;
  if not found then
    raise exception 'profile missing' using errcode = '28000';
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

  -- every product must exist and be in stock; merged quantity per product must stay <= 99
  select true into v_bad
  from (
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'qty')::int) as qty
    from jsonb_array_elements(p_lines) e group by 1
  ) l
  left join public.products p on p.id = l.product_id
  where p.id is null or not p.in_stock or l.qty > 99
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

    insert into public.orders (buyer_id, farm_id, buyer_name, pickup_date)
    values (v_uid, v_farm.id, coalesce(nullif(v_name, ''), 'Kupac'), v_date)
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

revoke all on function public.place_orders(jsonb, jsonb) from public, anon;
grant execute on function public.place_orders(jsonb, jsonb) to authenticated;
