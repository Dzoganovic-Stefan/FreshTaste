import { distanceKm, sortByDistance } from './geo';

const podgorica = { lat: 42.441, lng: 19.263 };
const niksic = { lat: 42.773, lng: 18.944 };

it('measures Podgorica to Nikšić at about 45 km', () => {
  expect(distanceKm(podgorica, niksic)).toBeGreaterThan(43);
  expect(distanceKm(podgorica, niksic)).toBeLessThan(47);
});

it('is zero for the same point', () => {
  expect(distanceKm(podgorica, podgorica)).toBe(0);
});

it('sorts nearest first and tags distance', () => {
  const sorted = sortByDistance(
    [
      { id: 'far', location: niksic },
      { id: 'near', location: { lat: 42.45, lng: 19.27 } },
    ],
    podgorica,
  );
  expect(sorted.map((s) => s.id)).toEqual(['near', 'far']);
  expect(sorted[0].distanceKm).toBeLessThan(2);
});
