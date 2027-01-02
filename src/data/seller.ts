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
import {
  ADDRESS_MAX,
  FARM_NAME_MAX,
  limitMessage,
  PRODUCT_NAME_MAX,
  TOWN_MAX,
  UNIT_MAX,
} from './limits';
import { send, writeOutcome } from './outcome';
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
  if (v.name.trim().length > FARM_NAME_MAX) {
    return `Naziv farme je predug (najviše ${FARM_NAME_MAX} znakova).`;
  }
  if (!v.town.trim()) return 'Upiši mjesto.';
  if (v.town.trim().length > TOWN_MAX) return `Mjesto je predugačko (najviše ${TOWN_MAX} znakova).`;
  if (!v.location) return 'Izaberi lokaciju: uzmi svoju lokaciju ili izaberi mjesto sa liste.';
  if (!v.pickupAddress.trim()) return 'Upiši adresu za preuzimanje.';
  if (v.pickupAddress.trim().length > ADDRESS_MAX) {
    return `Adresa je predugačka (najviše ${ADDRESS_MAX} znakova).`;
  }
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

const FARM_NOT_SAVED = 'Farma nije sačuvana. Provjeri vezu i pokušaj ponovo.';
const FARM_UNKNOWN =
  'Ne znamo da li je farma sačuvana jer je veza pala. Provjeri vezu i pritisni "Sačuvaj farmu" ponovo: ništa se neće duplirati.';
const IMAGE_NOT_SAVED = 'Slika nije sačuvana. Provjeri vezu i pokušaj ponovo.';
const IMAGE_UNKNOWN =
  'Ne znamo da li je slika sačuvana jer je veza pala. Provjeri vezu i pritisni "Sačuvaj farmu" ponovo.';

/** Does the saved farm already hold what the form says? Used to read a lost answer back. */
function farmMatches(f: OwnFarm, v: FarmInput): boolean {
  const row = farmRow(v);
  const days = [...f.pickup.days].sort((a, b) => a - b);
  return (
    f.name === row.name &&
    f.town === row.town &&
    f.location.lat === row.lat &&
    f.location.lng === row.lng &&
    f.pickupAddress === row.pickup_address &&
    f.pickup.fromHour === row.pickup_from_hour &&
    f.pickup.toHour === row.pickup_to_hour &&
    days.length === row.pickup_days.length &&
    days.every((d, i) => d === row.pickup_days[i])
  );
}

/**
 * Writes the farm row. A refusal is final. When no answer came back the row may exist anyway, so it
 * is read again: if it holds the form, that counts as saved; a second insert is never sent blindly
 * (one farm per owner: a repeated insert that meets the first one continues as an update).
 */
async function writeFarm(
  client: SupabaseClient,
  userId: string,
  existing: OwnFarm | null,
  input: FarmInput,
): Promise<OwnFarm> {
  const table = client.from('farms');
  const res = await send(() =>
    existing
      ? table.update(farmRow(input)).eq('id', existing.id).select(FARM_COLUMNS).single<FarmRow>()
      : table
          .insert({ owner_id: userId, ...farmRow(input) })
          .select(FARM_COLUMNS)
          .single<FarmRow>(),
  );
  const outcome = writeOutcome(res);
  if (outcome === 'ok') return mapOwnFarm(res.data!);

  if (outcome === 'rejected') {
    if (!existing && res.error?.code === '23505') {
      const mine = await fetchMyFarm(client, userId).catch(() => null);
      if (mine) return writeFarm(client, userId, mine, input); // an earlier send did arrive
    }
    throw new Error(farmErrorMessage(res.error!));
  }

  let mine: OwnFarm | null;
  try {
    mine = await fetchMyFarm(client, userId);
  } catch {
    throw new Error(FARM_UNKNOWN);
  }
  if (mine && farmMatches(mine, input)) return mine;
  if (mine && !existing) return writeFarm(client, userId, mine, input);
  throw new Error(FARM_NOT_SAVED);
}

/**
 * Creates or updates the seller's farm, then the pictures. The farm row comes first, because the
 * storage rule only lets the owner write into the folder named after an existing farm.
 * A picture that fails does not undo the saved data: `imageError` says what to repeat.
 *
 * A new picture file is deleted again only when the server refused to link it to the farm. When the
 * answer was lost, the farm is read again: if it points at the file, all is well; if not, the file is
 * kept (the write may still arrive), so the farm is never left pointing at a deleted file.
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
  let farm = await writeFarm(client, userId, existing, input);
  let imageError: string | null = null;

  for (const [kind, img, column, prop, old] of [
    ['logo', images.logo, 'logo_url', 'logoUrl', farm.logoUrl],
    ['cover', images.cover, 'cover_url', 'coverUrl', farm.coverUrl],
  ] as const) {
    if (!img) continue;
    let url: string;
    try {
      url = await uploadFarmImage(client, farm.id, kind, img.bytes);
    } catch (e) {
      imageError = e instanceof ImageError ? e.message : IMAGE_NOT_SAVED;
      continue;
    }
    const res = await send(() =>
      client
        .from('farms')
        .update({ [column]: url })
        .eq('id', farm.id)
        .select(FARM_COLUMNS)
        .single<FarmRow>(),
    );
    const outcome = writeOutcome(res);
    if (outcome === 'ok') {
      farm = mapOwnFarm(res.data!);
      await removeFarmImage(client, old); // the replaced file is not kept
    } else if (outcome === 'rejected') {
      await removeFarmImage(client, url); // the server said no: the new file belongs to nothing
      imageError = limitMessage(res.error!) ?? IMAGE_NOT_SAVED;
    } else {
      const fresh = await fetchMyFarm(client, userId).catch(() => null);
      if (fresh && fresh[prop] === url) {
        farm = fresh; // the write went through, only the answer was lost
        await removeFarmImage(client, old);
      } else {
        imageError = fresh ? IMAGE_NOT_SAVED : IMAGE_UNKNOWN; // the new file stays
      }
    }
  }
  return { farm, imageError };
}

export function farmErrorMessage(e: { message: string; code?: string }): string {
  const limit = limitMessage(e);
  if (limit) return limit;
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
  if (v.name.trim().length > PRODUCT_NAME_MAX) {
    return `Naziv je predug (najviše ${PRODUCT_NAME_MAX} znakova).`;
  }
  if (!v.category) return 'Izaberi kategoriju.';
  if (v.priceCents === null) return 'Upiši cijenu u eurima, na primjer 9,50.';
  if (!v.unit.trim()) return 'Upiši jedinicu, na primjer kg ili tegla.';
  if (v.unit.trim().length > UNIT_MAX) {
    return `Jedinica je predugačka (najviše ${UNIT_MAX} znakova).`;
  }
  return null;
}

export function productErrorMessage(e: { message: string; code?: string }): string {
  const limit = limitMessage(e);
  if (limit) return limit;
  if (e.code === '42501') return 'Nemaš pravo da mijenjaš ovaj proizvod.';
  return 'Proizvod nije sačuvan. Provjeri vezu i pokušaj ponovo.';
}

/** Postgres "unique_violation": the unique index on (farm_id, photo_url). */
const UNIQUE_VIOLATION = '23505';
const PRODUCT_NOT_SAVED = 'Proizvod nije sačuvan. Provjeri vezu i pokušaj ponovo.';
const PRODUCT_UNKNOWN =
  'Ne znamo da li je proizvod sačuvan jer je veza pala. Provjeri vezu i pritisni dugme za čuvanje ponovo: prije slanja provjerimo da li proizvod već postoji.';

/**
 * What one open product form remembers between presses of "Sačuvaj": the picture that is already
 * uploaded (so a repeat does not upload it again), whether a write was sent with it, and the row once
 * it has been seen in the database (so later presses edit that row, whatever else fails).
 * Keep one object per open form; `saveProduct` fills it in and clears it after a successful save.
 */
export type SaveAttempt = { bytes?: Uint8Array; url?: string; sent?: boolean; row?: Product };

/** Forgets the picture of the attempt (not the row: the row is still in the database). */
const clearPicture = (a: SaveAttempt) => {
  a.bytes = undefined;
  a.url = undefined;
  a.sent = undefined;
};
const clearAttempt = (a: SaveAttempt) => {
  clearPicture(a);
  a.row = undefined;
};

type ProductFields = { name: string; category: CategoryId; price_cents: number; unit: string };

const productHolds = (p: Product, f: ProductFields) =>
  p.name === f.name &&
  p.category === f.category &&
  p.priceCents === f.price_cents &&
  p.unit === f.unit;

async function readProduct(
  client: SupabaseClient,
  by: { id: string } | { farmId: string; photoUrl: string },
): Promise<Product | null> {
  const q = client.from('products').select(PRODUCT_COLUMNS);
  const { data, error } = await (
    'id' in by ? q.eq('id', by.id) : q.eq('farm_id', by.farmId).eq('photo_url', by.photoUrl)
  ).maybeSingle<ProductRow>();
  if (error) throw new Error(error.message);
  return data ? mapProduct(data) : null;
}

/**
 * Adds or edits a product.
 *
 * A new picture is uploaded first and then linked from the row; the replaced file is deleted only
 * after the row is saved. The new file is deleted again only when the server REFUSED the write. When
 * the answer was lost (network, timeout, server error) the write may have gone through, so the row is
 * read again: found = saved; not found = the file is kept and the next press of "Sačuvaj" reuses it.
 *
 * A repeated save of a new product looks for the row it may already have added (recognised by its
 * picture link, because the client may not choose the row id) and edits it instead of inserting
 * again; once a press has seen the row, every later press edits it. This cannot be airtight: a first
 * send that reaches the server only AFTER the repeat has looked can still add a second row. Closing
 * that needs a rule in the database (a new migration).
 * Pass the same `attempt` object for every press on the same open form.
 */
export async function saveProduct(
  client: SupabaseClient,
  farmId: string,
  existing: Product | null,
  input: ProductInput,
  image: NewImage,
  attempt: SaveAttempt = {},
): Promise<Product> {
  const problem = validateProduct(input, !!image || !!existing?.photoUrl);
  if (problem) throw new Error(problem);
  const fields: ProductFields = {
    name: input.name.trim(),
    category: input.category!,
    price_cents: input.priceCents!,
    unit: input.unit.trim(),
  };
  const lookup = async (by: Parameters<typeof readProduct>[1]) => {
    try {
      return await readProduct(client, by);
    } catch {
      throw new Error(PRODUCT_UNKNOWN);
    }
  };

  // A row seen by an earlier press is newer than the screen's copy of the product.
  let current = attempt.row ?? existing;
  const stale = new Set<string>(); // files to delete once the row is saved
  if (existing?.photoUrl) stale.add(existing.photoUrl);
  if (attempt.row?.photoUrl) stale.add(attempt.row.photoUrl);

  // An earlier press uploaded another picture than the one now chosen: if its row was written after
  // all, continue with that row instead of adding a second product.
  if (attempt.url && attempt.bytes !== image?.bytes) {
    const left = await lookup({ farmId, photoUrl: attempt.url });
    if (left) {
      current = attempt.row = left;
      if (left.photoUrl) stale.add(left.photoUrl);
    }
    clearPicture(attempt);
  }

  if (image && !attempt.url) {
    attempt.url = await uploadFarmImage(client, farmId, 'product', image.bytes);
    attempt.bytes = image.bytes;
  }
  const url = image ? (attempt.url ?? null) : null;

  // A repeat of an insert whose answer never came: find the row before sending anything.
  if (!current && url && attempt.sent) {
    const found = await lookup({ farmId, photoUrl: url });
    if (found) current = attempt.row = found;
  }

  const resent = !!attempt.sent; // an earlier send with this file got no answer
  attempt.sent = true;
  const write = (row: Product | null) =>
    send(() => {
      const table = client.from('products'); // one builder per write
      return row
        ? table
            .update({ ...fields, ...(url ? { photo_url: url } : {}) })
            .eq('id', row.id)
            .select(PRODUCT_COLUMNS)
            .single<ProductRow>()
        : table
            .insert({ farm_id: farmId, ...fields, photo_url: url })
            .select(PRODUCT_COLUMNS)
            .single<ProductRow>();
    });
  let res = await write(current);
  let outcome = writeOutcome(res);

  // "Unique violation" on an insert: a product with this very picture is already in the farm (an
  // earlier press wrote it, or a send still in flight did). That is the product we are saving: read
  // that row and edit it, and never delete its picture. If the row cannot be read, the error is
  // thrown with the picture and the attempt kept, so the next press tries again.
  if (outcome === 'rejected' && res.error?.code === UNIQUE_VIOLATION && url && !current) {
    const found = await lookup({ farmId, photoUrl: url });
    if (!found) throw new Error(PRODUCT_NOT_SAVED);
    current = attempt.row = found;
    res = await write(current);
    outcome = writeOutcome(res);
  }

  if (outcome === 'rejected') {
    if (url) {
      // The refusal is about THIS write. If an earlier send with the same file got no answer, that one
      // may have been applied: only a read that shows the row does not use the file allows deleting it.
      // 23505 on an update: another product already holds this picture, so it is in use
      let unused = current?.photoUrl !== url && res.error?.code !== UNIQUE_VIOLATION;
      if (unused && resent) {
        try {
          const now = await readProduct(
            client,
            current ? { id: current.id } : { farmId, photoUrl: url },
          );
          if (now) current = attempt.row = now;
          unused = !now || now.photoUrl !== url;
        } catch {
          unused = false;
        }
      }
      if (unused) {
        await removeFarmImage(client, url);
        clearPicture(attempt);
      }
    }
    throw new Error(productErrorMessage(res.error!));
  }

  let saved: Product;
  if (outcome === 'ok') {
    saved = mapProduct(res.data!);
  } else {
    const fresh = await lookup(current ? { id: current.id } : { farmId, photoUrl: url! });
    if (fresh) attempt.row = fresh;
    if (!fresh || !productHolds(fresh, fields) || (url && fresh.photoUrl !== url)) {
      throw new Error(PRODUCT_NOT_SAVED); // the picture stays: the next press reuses it
    }
    saved = fresh;
  }

  for (const file of stale) if (file !== saved.photoUrl) await removeFarmImage(client, file);
  clearAttempt(attempt);
  return saved;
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
