import type { SupabaseClient } from '@supabase/supabase-js';

import { sampleCatalog } from './catalog';
import { mapFarm, mapProduct, type FarmRow, type ProductRow } from './mappers';
import { loadCatalog } from './repository';

const farmRow: FarmRow = {
  id: 'a0000000-0000-4000-8000-000000000001',
  name: 'Pčelinjak Brdo',
  town: 'Danilovgrad',
  lat: 42.553,
  lng: 19.105,
  logo_url: null,
  cover_url: 'https://x/c.jpg',
  description: 'Med.',
  pickup_address: 'Brdo bb',
  pickup_hours: 'Pon–Sub 9–18',
  pickup_days: [1, 2, 3, 4, 5, 6],
  pickup_from_hour: 9,
  pickup_to_hour: 18,
  approved: true,
};
const productRow: ProductRow = {
  id: 'b0000000-0000-4000-8000-000000000001',
  farm_id: farmRow.id,
  name: 'Livadski med',
  category: 'honey',
  price_cents: 950,
  unit: 'tegla 450 g',
  photo_url: null,
  in_stock: true,
};

type Result = { data: unknown; error: { message: string } | null };
/** Minimal stand-in for supabase.from(t).select(c)[.eq(k, v)].order(o).returns(); `filters` records the eq calls. */
function fakeClient(byTable: Record<string, Result>, filters: [string, unknown][] = []) {
  return {
    from: (table: string) => {
      const q = {
        eq: (k: string, v: unknown) => {
          filters.push([`${table}.${k}`, v]);
          return q;
        },
        order: () => ({ returns: async () => byTable[table] }),
      };
      return { select: () => q };
    },
  } as unknown as SupabaseClient;
}

it('maps snake_case rows to the app types', () => {
  expect(mapFarm(farmRow)).toEqual({
    id: farmRow.id,
    name: 'Pčelinjak Brdo',
    town: 'Danilovgrad',
    location: { lat: 42.553, lng: 19.105 },
    logoUrl: null,
    coverUrl: 'https://x/c.jpg',
    description: 'Med.',
    pickupAddress: 'Brdo bb',
    pickupHours: 'Pon–Sub 9–18',
    pickup: { days: [1, 2, 3, 4, 5, 6], fromHour: 9, toHour: 18 },
  });
  expect(mapProduct(productRow)).toEqual({
    id: productRow.id,
    farmId: farmRow.id,
    name: 'Livadski med',
    category: 'honey',
    priceCents: 950,
    unit: 'tegla 450 g',
    photoUrl: null,
    inStock: true,
  });
});

it('uses sample data only when Supabase is not configured', async () => {
  expect(await loadCatalog(null)).toBe(sampleCatalog);
});

it('loads farms and products from Supabase', async () => {
  const catalog = await loadCatalog(
    fakeClient({
      farms: { data: [farmRow], error: null },
      products: { data: [productRow], error: null },
    }),
  );
  expect(catalog.farms.map((f) => f.name)).toEqual(['Pčelinjak Brdo']);
  expect(catalog.products[0].farmId).toBe(catalog.farms[0].id);
});

it('throws on a failed request instead of falling back to sample data', async () => {
  await expect(
    loadCatalog(
      fakeClient({
        farms: { data: null, error: { message: 'Failed to fetch' } },
        products: { data: [], error: null },
      }),
    ),
  ).rejects.toThrow('Failed to fetch');
});

it('asks only for approved farms and drops products of farms that are not in the list', async () => {
  const filters: [string, unknown][] = [];
  const other = { ...productRow, id: 'b-other', farm_id: 'a-not-approved' };
  const catalog = await loadCatalog(
    fakeClient(
      {
        farms: { data: [farmRow], error: null },
        products: { data: [productRow, other], error: null },
      },
      filters,
    ),
  );
  expect(filters).toContainEqual(['farms.approved', true]);
  expect(catalog.products.map((p) => p.id)).toEqual([productRow.id]); // the owner's own waiting farm never reaches buyers' lists
});
