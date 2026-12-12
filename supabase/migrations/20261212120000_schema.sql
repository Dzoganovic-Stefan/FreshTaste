-- FreshTaste: core schema (profiles, farms, products, orders, order_items).
-- Row Level Security and grants are in the next migration (20261212120100_rls.sql).

create type public.user_role as enum ('buyer', 'seller');
create type public.product_category as enum ('veggies', 'fruit', 'dairy', 'eggs', 'honey', 'bakery');
create type public.order_status as enum ('pending', 'confirmed', 'ready', 'picked_up', 'cancelled');

-- One profile per auth user; created by trigger on sign-up.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'buyer',
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.farms (
  id uuid primary key default gen_random_uuid(),
  -- Null = demo/unclaimed farm (seed data). One farm per seller for the MVP.
  owner_id uuid unique references public.profiles (id) on delete set null,
  name text not null check (length(trim(name)) > 0),
  town text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  logo_url text,
  cover_url text,
  description text not null default '',
  pickup_address text not null,
  pickup_hours text not null, -- display label, e.g. 'Sub 8–13'
  pickup_days smallint[] not null
    check (cardinality(pickup_days) > 0 and pickup_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]), -- 0 = Sunday
  pickup_from_hour smallint not null check (pickup_from_hour between 0 and 23),
  pickup_to_hour smallint not null check (pickup_to_hour between 1 and 24),
  created_at timestamptz not null default now(),
  check (pickup_to_hour > pickup_from_hour)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  category public.product_category not null,
  price_cents integer not null check (price_cents between 1 and 1000000), -- EUR cents
  unit text not null, -- e.g. 'kg', 'tegla 450 g'
  photo_url text,
  in_stock boolean not null default true,
  created_at timestamptz not null default now()
);
create index products_farm_id_idx on public.products (farm_id);

-- One order per farm. Rows are created only by public.place_orders().
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid references public.profiles (id) on delete set null,
  farm_id uuid not null references public.farms (id) on delete restrict,
  buyer_name text not null, -- copy, so the seller still sees who picks up
  pickup_date date not null,
  status public.order_status not null default 'pending',
  total_cents integer not null default 0 check (total_cents >= 0),
  created_at timestamptz not null default now()
);
create index orders_buyer_id_idx on public.orders (buyer_id);
create index orders_farm_id_idx on public.orders (farm_id);

-- Name, unit and price are copies from the moment of ordering.
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  name text not null,
  unit text not null,
  price_cents integer not null check (price_cents > 0),
  qty integer not null check (qty between 1 and 99)
);
create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);

-- Sign-up hook: profile with role + display name from the sign-up metadata.
-- Only 'seller' can be requested; anything else becomes 'buyer'.
create function public.handle_new_user()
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
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Kupac'
    )
  );
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
