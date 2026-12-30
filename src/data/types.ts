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
  pickupHours: string; // display label, e.g. "Sub 8–13"
  pickup: PickupWindow;
};

/** The signed-in seller's own farm. `approved` is false until the admin approves it. */
export type OwnFarm = Farm & { approved: boolean };

/** Weekly pickup window. days: 0 = Sunday … 6 = Saturday; hours in local time. */
export type PickupWindow = { days: number[]; fromHour: number; toHour: number };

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

export type CartLine = { productId: string; qty: number };

export type OrderStatus = 'pending' | 'confirmed' | 'ready' | 'picked_up' | 'cancelled';

export type Order = {
  id: string;
  farmId: string;
  lines: { productId: string; name: string; unit: string; qty: number; priceCents: number }[];
  totalCents: number;
  pickupDate: string; // YYYY-MM-DD
  status: OrderStatus;
  createdAt: string; // ISO
  /** Checkout attempt key (orders made by place_orders); lets the app recognise an order that did go through. */
  requestId?: string | null;
  /** The buyer's one message to the farm (at most 300 characters). */
  buyerNote?: string | null;
  /** The farm's one reply (at most 300 characters). */
  sellerNote?: string | null;
};

/** An order as the farm sees it: with the buyer's name and email. */
export type FarmOrder = Order & { buyerName: string; buyerEmail: string | null };

export const NOTE_MAX = 300;
