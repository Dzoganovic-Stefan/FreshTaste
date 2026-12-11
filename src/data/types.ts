import type { LatLng } from '@/lib/geo';
import type { CategoryId } from '@/theme/tokens';

export type Farm = {
  id: string;
  name: string;
  town: string;
  location: LatLng;
  logoUrl: string | null;
  coverUrl: string | null;
  description: string;
  pickupAddress: string;
  pickupHours: string; // e.g. "Sub 8–13"
};

export type Product = {
  id: string;
  farmId: string;
  name: string;
  category: CategoryId;
  priceCents: number;
  unit: string; // e.g. "kg", "tegla 450 g"
  photoUrl: string | null;
  inStock: boolean;
};

/** Product joined with its farm and distance from the buyer, ready for cards. */
export type ProductListing = Product & { farmName: string; distanceKm: number };
