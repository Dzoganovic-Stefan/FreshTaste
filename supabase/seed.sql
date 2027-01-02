-- FreshTaste demo data: the same 6 farms and 9 products as src/data/sample-data.ts.
-- Demo farms have no owner (owner_id null) and are approved, so the app is not empty. Safe to re-run.
-- Stays within the limits of 20270101120000_limits.sql (text lengths, at most 100 products per farm)
-- and has no picture links, so it runs before and after that migration.

insert into public.farms (id, owner_id, approved, name, town, lat, lng, description, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour)
values
  ('a0000000-0000-4000-8000-000000000001', null, true, 'Pčelinjak Brdo', 'Danilovgrad', 42.553, 19.105, 'Porodični pčelinjak na obroncima iznad Zete. Livadski i kestenov med.', 'Brdo bb, Danilovgrad', 'Pon–Sub 9–18', array[1, 2, 3, 4, 5, 6]::smallint[], 9, 18),
  ('a0000000-0000-4000-8000-000000000002', null, true, 'Zelena dolina', 'Podgorica', 42.47, 19.28, 'Sezonsko povrće uzgojeno bez pesticida, brano isto jutro.', 'Zagorič, Podgorica', 'Uto, Čet, Sub 8–13', array[2, 4, 6]::smallint[], 8, 13),
  ('a0000000-0000-4000-8000-000000000003', null, true, 'Stari voćnjak', 'Bijelo Polje', 43.038, 19.747, 'Stare sorte jabuka i krušaka sa sjevera.', 'Nedakusi, Bijelo Polje', 'Sub 9–14', array[6]::smallint[], 9, 14),
  ('a0000000-0000-4000-8000-000000000004', null, true, 'Sunčane koke', 'Golubovci', 42.335, 19.231, 'Jaja kokošaka iz slobodnog uzgoja.', 'Mataguži, Golubovci', 'Svaki dan 8–20', array[0, 1, 2, 3, 4, 5, 6]::smallint[], 8, 20),
  ('a0000000-0000-4000-8000-000000000005', null, true, 'Mljekara Planina', 'Nikšić', 42.773, 18.944, 'Sir i kajmak od mlijeka sa planinskih pašnjaka.', 'Kličevo, Nikšić', 'Pet–Ned 9–15', array[5, 6, 0]::smallint[], 9, 15),
  ('a0000000-0000-4000-8000-000000000006', null, true, 'Pekara Kod Mila', 'Podgorica', 42.44, 19.25, 'Hljeb na kvascu i kukuruzni hljeb iz krušne peći.', 'Stara Varoš, Podgorica', 'Pon–Sub 6–12', array[1, 2, 3, 4, 5, 6]::smallint[], 6, 12)
on conflict (id) do nothing;

insert into public.products (id, farm_id, name, category, price_cents, unit, in_stock)
values
  ('b0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Livadski med', 'honey', 950, 'tegla 450 g', true),
  ('b0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000002', 'Paradajz', 'veggies', 450, 'kg', true),
  ('b0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000003', 'Jabuke ajdared', 'fruit', 180, 'kg', true),
  ('b0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004', 'Domaća jaja', 'eggs', 300, '10 kom', true),
  ('b0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000005', 'Njeguški sir', 'dairy', 1400, 'kg', true),
  ('b0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000006', 'Kukuruzni hljeb', 'bakery', 250, 'kom', true),
  ('b0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000002', 'Paprika', 'veggies', 350, 'kg', true),
  ('b0000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000005', 'Kajmak', 'dairy', 1200, 'kg', false),
  ('b0000000-0000-4000-8000-000000000009', 'a0000000-0000-4000-8000-000000000001', 'Kestenov med', 'honey', 1100, 'tegla 450 g', true)
on conflict (id) do nothing;

