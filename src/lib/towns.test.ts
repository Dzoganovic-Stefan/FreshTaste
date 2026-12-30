import { distanceKm } from './geo';
import { TOWNS } from './towns';

it('lists unique Montenegrin towns with coordinates inside the country', () => {
  expect(new Set(TOWNS.map((t) => t.name)).size).toBe(TOWNS.length);
  for (const t of TOWNS) {
    expect(t.location.lat).toBeGreaterThan(41.8);
    expect(t.location.lat).toBeLessThan(43.6);
    expect(t.location.lng).toBeGreaterThan(18.4);
    expect(t.location.lng).toBeLessThan(20.4);
  }
});

it('has the towns of the demo farms near where the seed puts them', () => {
  const seedFarms = {
    Danilovgrad: { lat: 42.553, lng: 19.105 },
    'Bijelo Polje': { lat: 43.038, lng: 19.747 },
    Golubovci: { lat: 42.335, lng: 19.231 },
    Nikšić: { lat: 42.773, lng: 18.944 },
  };
  for (const [name, at] of Object.entries(seedFarms)) {
    const town = TOWNS.find((t) => t.name === name)!;
    expect(distanceKm(town.location, at)).toBeLessThan(1);
  }
});

it('is sorted by name, so the list is easy to scan', () => {
  const names = TOWNS.map((t) => t.name);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'sr')));
});
