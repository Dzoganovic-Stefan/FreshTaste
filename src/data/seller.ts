import type { SupabaseClient } from '@supabase/supabase-js';

import type { LatLng } from '@/lib/geo';
import { ImageError, removeFarmImage, uploadFarmImage, type ImageKind } from '@/lib/images';
import { pickupLabel } from '@/lib/pickup';
import type { CategoryId } from '@/theme/tokens';

import {
  FARM_COLUMNS,
  PRODUCT_COLUMNS,
  mapOwnFarm,
  mapProduct,
  type FarmRow,
  type ProductRow,
} from './mappers';
import type { OwnFarm, PickupWindow, Product } from './types';

export async function fetchMyFarm(client: SupabaseClient, userId: string): Promise<OwnFarm | null> {
  const { data, error } = await client
    .from('farms')
    .select(FARM_COLUMNS)
    .eq('owner_id', userId)
    .maybeSingle<FarmRow>();
  if (error) throw new Error(error.message);
  return data ? mapOwnFarm(data) : null;
}

export async function fetchMyProducts(client: SupabaseClient, farmId: string): Promise<Product[]> {
  const { data, error } = await client
    .from('products')
    .select(PRODUCT_COLUMNS)
    .eq('farm_id', farmId)
    .order('name')
    .returns<ProductRow[]>();
  if (error) throw new Error(error.message);
  return data.map(mapProduct);
}

// --- Farm ------------------------------------------------------------------------------------------

export type FarmInput = {
  name: string;
  town: string;
  location: LatLng | null;
  pickupAddress: string;
  pickup: PickupWindow;
};

/** First problem in the form, as a message for the screen; null when it can be saved. */
export function validateFarm(v: FarmInput): string | null {
  if (!v.name.trim()) return 'Upiši naziv farme.';
  if (!v.town.trim()) return 'Upiši mjesto.';
  if (!v.location) return 'Izaberi lokaciju: uzmi svoju lokaciju ili izaberi mjesto sa liste.';
  if (!v.pickupAddress.trim()) return 'Upiši adresu za preuzimanje.';
  if (v.pickup.days.length === 0) return 'Izaberi bar jedan dan preuzimanja.';
  const { fromHour, toHour } = v.pickup;
  if (!(fromHour >= 0 && fromHour <= 23 && toHour >= 1 && toHour <= 24 && toHour > fromHour)) {
    return 'Sati preuzimanja nisu ispravni: "do" mora biti poslije "od".';
  }
  return null;
}

const farmRow = (v: FarmInput) => ({
  name: v.name.trim(),
  town: v.town.trim(),
  lat: v.location!.lat,
  lng: v.location!.lng,
  pickup_address: v.pickupAddress.trim(),
  pickup_hours: pickupLabel(v.pickup),
  pickup_days: [...v.pickup.days].sort((a, b) => a - b),
  pickup_from_hour: v.pickup.fromHour,
  pickup_to_hour: v.pickup.toHour,
});

export type NewImage = { bytes: Uint8Array } | null | undefined;

export type SaveFarmResult = { farm: OwnFarm; imageError: string | null };

/**
 * Creates or updates the seller's farm, then the pictures. The farm row comes first, because the
 * storage rule only lets the owner write into the folder named after an existing farm.
 * A picture that fails does not undo the saved data: `imageError` says what to repeat.
 */
export async function saveFarm(
  client: SupabaseClient,
  userId: string,
  existing: OwnFarm | null,
  input: FarmInput,
  images: { logo?: NewImage; cover?: NewImage } = {},
): Promise<SaveFarmResult> {
  const problem = validateFarm(input);
  if (problem) throw new Error(problem);
  const table = client.from('farms');
  const { data, error } = existing
    ? await table
        .update(farmRow(input))
        .eq('id', existing.id)
        .select(FARM_COLUMNS)
        .single<FarmRow>()
    : await table
        .insert({ owner_id: userId, ...farmRow(input) })
        .select(FARM_COLUMNS)
        .single<FarmRow>();
  if (error) throw new Error(farmErrorMessage(error));
  let farm = mapOwnFarm(data);
  let imageError: string | null = null;

  for (const [kind, img, column, old] of [
    ['logo', images.logo, 'logo_url', farm.logoUrl],
    ['cover', images.cover, 'cover_url', farm.coverUrl],
  ] as const) {
    if (!img) continue;
    let url: string | null = null;
    try {
      url = await uploadFarmImage(client, farm.id, kind, img.bytes);
      const res = await client
        .from('farms')
        .update({ [column]: url })
        .eq('id', farm.id)
        .select(FARM_COLUMNS)
        .single<FarmRow>();
      if (res.error) throw new Error(res.error.message);
      farm = mapOwnFarm(res.data);
      await removeFarmImage(client, old); // the replaced file is not kept
    } catch (e) {
      if (url) await removeFarmImage(client, url); // uploaded, but the farm row was not updated
      imageError =
        e instanceof ImageError
          ? e.message
          : 'Slika nije sačuvana. Provjeri vezu i pokušaj ponovo.';
    }
  }
  return { farm, imageError };
}

export function farmErrorMessage(e: { message: string; code?: string }): string {
  if (e.code === '23505') return 'Već imaš farmu.';
  if (e.code === '42501') return 'Nemaš pravo da napraviš ili izmijeniš ovu farmu.';
  return 'Farma nije sačuvana. Provjeri vezu i pokušaj ponovo.';
}

// --- Products --------------------------------------------------------------------------------------

export type ProductInput = {
  name: string;
  category: CategoryId | null;
  priceCents: number | null;
  unit: string;
};

export function validateProduct(v: ProductInput, hasPhoto: boolean): string | null {
  if (!hasPhoto) return 'Dodaj fotografiju proizvoda.';
  if (!v.name.trim()) return 'Upiši naziv proizvoda.';
  if (v.name.trim().length > 60) return 'Naziv je predug (najviše 60 slova).';
  if (!v.category) return 'Izaberi kategoriju.';
  if (v.priceCents === null) return 'Upiši cijenu u eurima, na primjer 9,50.';
  if (!v.unit.trim()) return 'Upiši jedinicu, na primjer kg ili tegla.';
  if (v.unit.trim().length > 40) return 'Jedinica je predugačka (najviše 40 slova).';
  return null;
}

export function productErrorMessage(e: { message: string; code?: string }): string {
  if (e.code === '42501') return 'Nemaš pravo da mijenjaš ovaj proizvod.';
  return 'Proizvod nije sačuvan. Provjeri vezu i pokušaj ponovo.';
}

/**
 * Adds or edits a product. A new picture is uploaded first and only then written to the row;
 * after that the replaced file is deleted from the bucket. If the row write fails, the new file is
 * deleted again, so nothing is left behind.
 */
export async function saveProduct(
  client: SupabaseClient,
  farmId: string,
  existing: Product | null,
  input: ProductInput,
  image: NewImage,
): Promise<Product> {
  const problem = validateProduct(input, !!image || !!existing?.photoUrl);
  if (problem) throw new Error(problem);
  const fields = {
    name: input.name.trim(),
    category: input.category!,
    price_cents: input.priceCents!,
    unit: input.unit.trim(),
  };
  const url = image ? await uploadFarmImage(client, farmId, 'product', image.bytes) : null;
  const table = client.from('products');
  const { data, error } = existing
    ? await table
        .update({ ...fields, ...(url ? { photo_url: url } : {}) })
        .eq('id', existing.id)
        .select(PRODUCT_COLUMNS)
        .single<ProductRow>()
    : await table
        .insert({ farm_id: farmId, ...fields, photo_url: url })
        .select(PRODUCT_COLUMNS)
        .single<ProductRow>();
  if (error) {
    await removeFarmImage(client, url);
    throw new Error(productErrorMessage(error));
  }
  if (url && existing?.photoUrl) await removeFarmImage(client, existing.photoUrl);
  return mapProduct(data);
}

export async function setProductInStock(
  client: SupabaseClient,
  id: string,
  inStock: boolean,
): Promise<void> {
  const { error } = await client.from('products').update({ in_stock: inStock }).eq('id', id);
  if (error) throw new Error(productErrorMessage(error));
}

/** Deletes the product row, then its picture from the bucket. */
export async function deleteProduct(client: SupabaseClient, product: Product): Promise<void> {
  const { error } = await client.from('products').delete().eq('id', product.id);
  if (error) throw new Error(productErrorMessage(error));
  await removeFarmImage(client, product.photoUrl);
}

export type { ImageKind };
