import { DEFAULT_LOCATION, listProducts, nearbyFarms, sampleCatalog } from './catalog';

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
  ).toEqual(['Livadski med']);
});

it('sorts farms by distance', () => {
  const farms = nearbyFarms(sampleCatalog, DEFAULT_LOCATION);
  expect(farms[0].town).toBe('Podgorica');
  expect(farms.at(-1)!.town).toBe('Bijelo Polje');
});
