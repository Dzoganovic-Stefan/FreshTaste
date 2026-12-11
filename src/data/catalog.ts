import { sortByDistance, type LatLng } from '@/lib/geo';
import type { CategoryId } from '@/theme/tokens';

import { sampleFarms, sampleProducts } from './sample-data';
import type { Farm, Product, ProductListing } from './types';

/** Default buyer location until location permission lands (plan step 6): Podgorica centre. */
export const DEFAULT_LOCATION: LatLng = { lat: 42.441, lng: 19.263 };

export type Catalog = { farms: Farm[]; products: Product[] };

export const sampleCatalog: Catalog = { farms: sampleFarms, products: sampleProducts };

export function nearbyFarms(catalog: Catalog, from: LatLng) {
  return sortByDistance(catalog.farms, from);
}

/** In-stock products, optionally filtered, nearest farm first. */
export function listProducts(
  catalog: Catalog,
  from: LatLng,
  opts: { category?: CategoryId; query?: string } = {},
): ProductListing[] {
  const farms = new Map(nearbyFarms(catalog, from).map((f) => [f.id, f]));
  const q = opts.query?.trim().toLocaleLowerCase('sr');
  return catalog.products
    .filter((p) => p.inStock)
    .filter((p) => !opts.category || p.category === opts.category)
    .filter((p) => !q || p.name.toLocaleLowerCase('sr').includes(q))
    .flatMap((p) => {
      const f = farms.get(p.farmId);
      return f ? [{ ...p, farmName: f.name, distanceKm: f.distanceKm }] : [];
    })
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/** One farm with its distance and all its products (in stock first). */
export function farmDetail(catalog: Catalog, id: string, from: LatLng) {
  const f = nearbyFarms(catalog, from).find((x) => x.id === id);
  if (!f) return null;
  const products = catalog.products
    .filter((p) => p.farmId === id)
    .sort((a, b) => Number(b.inStock) - Number(a.inStock));
  return { ...f, products };
}

/** Category ids a farm sells (in stock), for chips on the farm list. */
export function farmCategories(catalog: Catalog, id: string): CategoryId[] {
  return [
    ...new Set(catalog.products.filter((p) => p.farmId === id && p.inStock).map((p) => p.category)),
  ];
}
