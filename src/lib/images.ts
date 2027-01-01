import type { SupabaseClient } from '@supabase/supabase-js';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { limitMessage, PICTURE_LIMIT_MESSAGE, PICTURES_PER_FARM_MAX } from '@/data/limits';

import { base64ToBytes, hasMetadata, isJpeg, stripJpegMetadata, toArrayBuffer } from './jpeg';

export const BUCKET = 'farm-images';
/** Same limit as the bucket on the server (2 MB). */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
/** A photo straight from a phone camera can be large; anything above this is refused before work starts. */
export const MAX_SOURCE_BYTES = 30 * 1024 * 1024;

/** [longest side in px, JPEG quality]: tried in order until the file fits. */
const ATTEMPTS: [number, number][] = [
  [1280, 0.8],
  [1024, 0.7],
  [800, 0.6],
];

export class ImageError extends Error {}

export type PickedImage = {
  uri: string;
  width: number;
  height: number;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

export type PreparedImage = { bytes: Uint8Array; previewUri: string };

// iPhone photos are often HEIC. They are accepted as input and always leave the phone as JPEG.
const INPUT_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
];
const INPUT_EXT = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'];
const WRONG_TYPE = 'Dozvoljene su samo JPG, PNG i WebP slike.';

/** Refuses what is clearly not a JPG/PNG/WebP photo, before any processing. */
export function checkPickedImage(a: PickedImage): void {
  const type = a.mimeType?.toLowerCase();
  if (type && !INPUT_TYPES.includes(type)) throw new ImageError(WRONG_TYPE);
  if (!type) {
    const ext = (a.fileName ?? a.uri).split('?')[0].split('.').pop()?.toLowerCase();
    const looksLikeFile =
      !!ext && ext.length <= 5 && /^[a-z0-9]+$/.test(ext) && !a.uri.startsWith('data:');
    if (looksLikeFile && !INPUT_EXT.includes(ext)) throw new ImageError(WRONG_TYPE);
  }
  if (a.fileSize && a.fileSize > MAX_SOURCE_BYTES) {
    throw new ImageError('Slika je prevelika. Izaberi sliku manju od 30 MB.');
  }
}

/** Longest side → `side` px (never enlarged). */
export function resizeTo(a: { width: number; height: number }, side: number) {
  if (Math.max(a.width, a.height) <= side) return null;
  return a.width >= a.height ? { width: side } : { height: side };
}

/**
 * Photo from camera or gallery → JPEG bytes ready to upload: longest side at most 1280 px,
 * smaller steps if the file is still over 2 MB, and no EXIF/GPS/XMP in what is sent.
 */
export async function prepareImage(a: PickedImage): Promise<PreparedImage> {
  checkPickedImage(a);
  for (const [side, quality] of ATTEMPTS) {
    let result;
    try {
      const ctx = ImageManipulator.manipulate(a.uri);
      const size = resizeTo(a, side);
      if (size) ctx.resize(size);
      const ref = await ctx.renderAsync();
      result = await ref.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: true });
    } catch {
      throw new ImageError('Ne mogu da obradim ovu sliku. Izaberi drugu.');
    }
    if (!result.base64) throw new ImageError('Ne mogu da obradim ovu sliku. Izaberi drugu.');
    const bytes = stripJpegMetadata(base64ToBytes(result.base64));
    if (!isJpeg(bytes)) throw new ImageError('Ne mogu da obradim ovu sliku. Izaberi drugu.');
    if (hasMetadata(bytes))
      throw new ImageError('Slika nosi podatke o lokaciji i ne smije se poslati.');
    if (bytes.length <= MAX_UPLOAD_BYTES) return { bytes, previewUri: result.uri };
  }
  throw new ImageError('Slika je prevelika i poslije smanjivanja. Izaberi drugu.');
}

// --- Storage -------------------------------------------------------------------------------------

export type ImageKind = 'logo' | 'cover' | 'product';

let seq = 0;
/** Unique file name part: no overwriting, so old pictures are replaced by upload + delete. */
export const uniqueName = () =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}${(seq++).toString(36)}`;

const NOT_SENT = 'Slika nije poslata. Provjeri vezu i pokušaj ponovo.';

export function storageErrorMessage(e: { message: string }): string {
  const limit = limitMessage(e);
  if (limit) return limit;
  const m = e.message.toLowerCase();
  if (m.includes('mime') || m.includes('not supported')) return WRONG_TYPE;
  if (m.includes('size') || m.includes('too large') || m.includes('exceed')) {
    return 'Slika je prevelika (najviše 2 MB).';
  }
  if (m.includes('row-level') || m.includes('policy') || m.includes('unauthorized')) {
    return 'Nemaš pravo da dodaš sliku u ovu farmu.';
  }
  return NOT_SENT;
}

/** Uploads to `<farmId>/<kind>-<unique>.jpg` and returns the public URL. */
export async function uploadFarmImage(
  client: SupabaseClient,
  farmId: string,
  kind: ImageKind,
  bytes: Uint8Array,
): Promise<string> {
  if (!isJpeg(bytes) || bytes.length > MAX_UPLOAD_BYTES) {
    throw new ImageError('Slika nije u ispravnom obliku.');
  }
  const file = `${kind}-${uniqueName()}.jpg`;
  const path = `${farmId}/${file}`;
  const bucket = client.storage.from(BUCKET);
  const { error } = await bucket.upload(path, toArrayBuffer(bytes), {
    contentType: 'image/jpeg',
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    let message = storageErrorMessage(error);
    // The Storage API may answer the database's refusal in its own words: ask the folder itself.
    if (message === NOT_SENT) {
      const all = await bucket.list(farmId, { limit: PICTURES_PER_FARM_MAX }).catch(() => null);
      if ((all?.data?.length ?? 0) >= PICTURES_PER_FARM_MAX) message = PICTURE_LIMIT_MESSAGE;
    }
    throw new ImageError(message);
  }
  // On phones a body can arrive empty. Compare the stored size with what was sent.
  const listed = await bucket.list(farmId, { search: file, limit: 1 }).catch(() => null);
  const stored = listed?.data?.find((f) => f.name === file);
  const size = (stored?.metadata as { size?: number } | undefined)?.size;
  if (typeof size === 'number' && size !== bytes.length) {
    await bucket.remove([path]).catch(() => null);
    throw new ImageError('Slika nije stigla cijela. Pokušaj ponovo.');
  }
  return bucket.getPublicUrl(path).data.publicUrl;
}

/** `https://…/storage/v1/object/public/farm-images/<path>` → `<path>`; null for any other URL. */
export function storagePathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const marker = `/storage/v1/object/public/${BUCKET}/`;
  const at = url.indexOf(marker);
  if (at < 0) return null;
  const path = decodeURIComponent(url.slice(at + marker.length).split('?')[0]);
  return path || null;
}

/** Deletes the stored file behind a picture URL. Best effort: a failure never blocks the screen. */
export async function removeFarmImage(
  client: SupabaseClient,
  url: string | null | undefined,
): Promise<boolean> {
  const path = storagePathFromUrl(url);
  if (!path) return false;
  try {
    const { error } = await client.storage.from(BUCKET).remove([path]);
    return !error;
  } catch {
    return false;
  }
}
