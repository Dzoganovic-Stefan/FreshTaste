export type LatLng = { lat: number; lng: number };

/** Great-circle distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Items with a location, sorted nearest first, each tagged with its distance. */
export function sortByDistance<T extends { location: LatLng }>(
  items: readonly T[],
  from: LatLng,
): (T & { distanceKm: number })[] {
  return items
    .map((i) => ({ ...i, distanceKm: distanceKm(from, i.location) }))
    .sort((x, y) => x.distanceKm - y.distanceKm);
}
