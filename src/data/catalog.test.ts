import {
  DEFAULT_LOCATION,
  farmCategories,
  farmDetail,
  listProducts,
  nearbyFarms,
  sampleCatalog,
} from './catalog';

it('lists only in-stock products, nearest first, with farm name and km', () => {
  const list = listProducts(sampleCatalog, DEFAULT_LOCATION);
  expect(list.some((p) => p.name === 'Kajmak')).toBe(false); // out of stock
  for (let i = 1; i < list.length; i++) {
    expect(list[i].distanceKm).toBeGreaterThanOrEqual(list[i - 1].distanceKm);
  }
  expect(list[0].farmName).toBeTruthy();
});

it('filters by category', () => {
  const list = listProducts(sampleCatalog, DEFAULT_LOCATION, { category: 'veggies' });
  expect(list.map((p) => p.name).sort()).toEqual(['Paprika', 'Paradajz']);
});

it('searches by name, ignoring case', () => {
  expect(
    listProducts(sampleCatalog, DEFAULT_LOCATION, { query: 'MED' }).map((p) => p.name),
  ).toEqual(['Livadski med', 'Kestenov med']);
});

it('sorts farms by distance', () => {
  const farms = nearbyFarms(sampleCatalog, DEFAULT_LOCATION);
  expect(farms[0].town).toBe('Podgorica');
  expect(farms.at(-1)!.town).toBe('Bijelo Polje');
});

it('returns farm detail with distance and in-stock products first', () => {
  const d = farmDetail(sampleCatalog, 'f5', DEFAULT_LOCATION)!;
  expect(d.name).toBe('Mljekara Planina');
  expect(d.distanceKm).toBeGreaterThan(40);
  expect(d.products.map((p) => p.name)).toEqual(['Njeguški sir', 'Kajmak']);
  expect(farmDetail(sampleCatalog, 'nope', DEFAULT_LOCATION)).toBeNull();
});

it('lists categories a farm has in stock', () => {
  expect(farmCategories(sampleCatalog, 'f5')).toEqual(['dairy']);
  expect(farmCategories(sampleCatalog, 'f1')).toEqual(['honey']);
});
