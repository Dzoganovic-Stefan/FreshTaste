-- FreshTaste step 9: the farm sees its orders and answers; the buyer leaves one message per order.
-- Existing migrations are not changed; this one only adds to them.
--
-- APPLY THIS BEFORE MERGING the branch step-9-seller-orders: that app reads `buyer_note`,
-- `seller_note` and `buyer_email`, and fails to load orders without them.
-- The app on `main` keeps working after this migration (it calls place_orders without p_notes).
-- It DROPS place_orders(jsonb, jsonb, uuid) and creates place_orders(jsonb, jsonb, uuid, jsonb).
--
-- Before applying, a read-only look for duplicates (the unique index in part 4 fails if any exist):
--   select farm_id, photo_url, count(*) from public.products
--   where photo_url is not null group by 1, 2 having count(*) > 1;
-- It must return no rows.

-- 1. Orders: buyer email and the two messages ----------------------------------------------------
-- buyer_email: copied by the server from auth.users when the order is made (never sent by the app).
-- buyer_note:  the buyer's one message to the farm ("Dolazimo između 10 i 13").
-- seller_note: the farm's one reply. Only the farm owner can write it (trigger below).
alter table public.orders add column buyer_email text;
alter table public.orders add column buyer_note text;
alter table public.orders add column seller_note text;
alter table public.orders add constraint orders_buyer_note_len
  check (buyer_note is null or char_length(buyer_note) <= 300);
alter table public.orders add constraint orders_seller_note_len
  check (seller_note is null or char_length(seller_note) <= 300);

-- orders that already exist get the email of their buyer
update public.orders o
set buyer_email = u.email
from auth.users u
where u.id = o.buyer_id and o.buyer_email is null;

-- The farm may now also write its reply. buyer_note, buyer_email, totals, buyer and farm never change.
grant update (status, seller_note) on public.orders to authenticated;

-- 2. Who may change what ----------------------------------------------------------------------------
-- Same trigger as before (not security definer: it must see the real caller), with the reply rules.
-- ORDER MATTERS: the reply check comes BEFORE the early exit for "status did not change", because the
-- buyer's cancel and the owner's edit after the end both keep or change the status in ways that
-- would otherwise skip it.
create or replace function public.orders_enforce_status_path()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_is_seller boolean;
  v_ok boolean;
begin
  new.seller_note := nullif(btrim(new.seller_note), ''); -- an empty reply is no reply
  -- Only API roles are restricted; migrations / dashboard (postgres, service_role) are not.
  if current_user not in ('anon', 'authenticated') then
    return new;
  end if;

  v_is_seller := exists (
    select 1 from public.farms f where f.id = old.farm_id and f.owner_id = v_uid
  );

  if new.seller_note is distinct from old.seller_note then
    if not v_is_seller then
      raise exception 'only the farm can write the reply' using errcode = '42501';
    end if;
    if old.status in ('picked_up', 'cancelled') then
      raise exception 'the reply can no longer be changed' using errcode = 'check_violation';
    end if;
  end if;

  if new.status = old.status then
    return new;
  end if;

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

-- 3. place_orders with a message per farm ---------------------------------------------------------
drop function public.place_orders(jsonb, jsonb, uuid);

-- p_lines:         [{"product_id": "<uuid>", "qty": 2}, ...]
-- p_pickup_dates:  {"<farm_id>": "2026-12-19", ...}   (one date per farm in the cart)
-- p_request_id:    optional; repeat the call with the same id to get the same orders back.
-- p_notes:         {"<farm_id>": "message"}  optional, at most 300 characters each, only for farms in the cart.
--                  The message is NOT part of the request fingerprint: a repeated call with another
--                  message returns the FIRST orders (with the first message) and makes no new order.
create function public.place_orders(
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
       or (e ->> 'qty')::int not between 1 and 99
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

  -- Same request again (lost response, app restart): return the orders made the first time.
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

revoke all on function public.place_orders(jsonb, jsonb, uuid, jsonb) from public, anon;
grant execute on function public.place_orders(jsonb, jsonb, uuid, jsonb) to authenticated;

-- 4. One product per picture ----------------------------------------------------------------------
-- A picture file name is unique, so a repeated "save" of a new product (after a lost answer) can only
-- ever find the first row, never add a second one. The app treats error 23505 as "the product exists".
create unique index products_farm_photo_uniq on public.products (farm_id, photo_url)
  where photo_url is not null;
