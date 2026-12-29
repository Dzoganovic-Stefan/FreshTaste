import type { CategoryId } from '@/theme/tokens';

import type { Farm, OwnFarm, Product } from './types';

/** Columns as stored in Supabase (snake_case). Keep in sync with supabase/migrations. */
export const FARM_COLUMNS =
  'id, name, town, lat, lng, logo_url, cover_url, description, pickup_address, pickup_hours, pickup_days, pickup_from_hour, pickup_to_hour, approved';
export const PRODUCT_COLUMNS =
  'id, farm_id, name, category, price_cents, unit, photo_url, in_stock';

export type FarmRow = {
  id: string;
  name: string;
  town: string;
  lat: number;
  lng: number;
  logo_url: string | null;
  cover_url: string | null;
  description: string;
  pickup_address: string;
  pickup_hours: string;
  pickup_days: number[];
  pickup_from_hour: number;
  pickup_to_hour: number;
  approved: boolean;
};

export type ProductRow = {
  id: string;
  farm_id: string;
  name: string;
  category: CategoryId;
  price_cents: number;
  unit: string;
  photo_url: string | null;
  in_stock: boolean;
};

export function mapFarm(r: FarmRow): Farm {
  return {
    id: r.id,
    name: r.name,
    town: r.town,
    location: { lat: r.lat, lng: r.lng },
    logoUrl: r.logo_url,
    coverUrl: r.cover_url,
    description: r.description,
    pickupAddress: r.pickup_address,
    pickupHours: r.pickup_hours,
    pickup: { days: r.pickup_days, fromHour: r.pickup_from_hour, toHour: r.pickup_to_hour },
  };
}

export function mapOwnFarm(r: FarmRow): OwnFarm {
  return { ...mapFarm(r), approved: r.approved };
}

export function mapProduct(r: ProductRow): Product {
  return {
    id: r.id,
    farmId: r.farm_id,
    name: r.name,
    category: r.category,
    priceCents: r.price_cents,
    unit: r.unit,
    photoUrl: r.photo_url,
    inStock: r.in_stock,
  };
}
