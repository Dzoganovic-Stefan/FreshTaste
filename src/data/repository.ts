import type { SupabaseClient } from '@supabase/supabase-js';

import { getSupabase } from '@/lib/supabase';

import { sampleCatalog, type Catalog } from './catalog';
import {
  FARM_COLUMNS,
  PRODUCT_COLUMNS,
  mapFarm,
  mapProduct,
  type FarmRow,
  type ProductRow,
} from './mappers';

/**
 * Loads farms and products from Supabase. Sample data is used ONLY when Supabase is not
 * configured (no/invalid keys). A failed request throws: the app shows an error with a retry
 * button instead of quietly offering farms that do not exist.
 */
export async function loadCatalog(client: SupabaseClient | null = getSupabase()): Promise<Catalog> {
  if (!client) return sampleCatalog;
  const [farms, products] = await Promise.all([
    // A seller also sees their own farm while it waits for approval; buyers' lists never include it.
    client
      .from('farms')
      .select(FARM_COLUMNS)
      .eq('approved', true)
      .order('name')
      .returns<FarmRow[]>(),
    client.from('products').select(PRODUCT_COLUMNS).order('name').returns<ProductRow[]>(),
  ]);
  if (farms.error) throw new Error(farms.error.message);
  if (products.error) throw new Error(products.error.message);
  const open = new Set(farms.data.map((f) => f.id));
  return {
    farms: farms.data.map(mapFarm),
    products: products.data.filter((p) => open.has(p.farm_id)).map(mapProduct),
  };
}
