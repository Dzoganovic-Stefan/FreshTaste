import type { CartLine } from '@/data/types';

/**
 * Identity of one checkout: the same products, quantities and pickup dates give the same text.
 * While it stays the same, a retry reuses the request key, so the server never makes the orders twice.
 * Change a product, a quantity or a date and the key changes too.
 */
export function checkoutFingerprint(
  cart: CartLine[],
  pickupDates: Record<string, string | undefined>,
): string {
  const lines = cart
    .map((l) => `${l.productId}:${l.qty}`)
    .sort()
    .join(',');
  const dates = Object.entries(pickupDates)
    .filter((e): e is [string, string] => !!e[1])
    .map(([farm, date]) => `${farm}:${date}`)
    .sort()
    .join(',');
  return `${lines}|${dates}`;
}

/**
 * Messages to send: one per farm that is still in the cart, trimmed, empty ones left out.
 * The message is deliberately NOT part of `checkoutFingerprint`: changing it must not start a new
 * checkout (the server returns the first orders for the same cart and dates, with the first message).
 */
export function cleanNotes(
  notes: Record<string, string | undefined> | undefined,
  farmIds: string[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of farmIds) {
    const n = notes?.[id]?.trim();
    if (n) out[id] = n;
  }
  return out;
}

export type CheckoutAttempt = { fingerprint: string; requestId: string };

/** Reads a stored attempt; anything unexpected counts as "no attempt". */
export function parseAttempt(raw: string | null): CheckoutAttempt | null {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    if (
      v &&
      typeof v === 'object' &&
      typeof (v as CheckoutAttempt).fingerprint === 'string' &&
      typeof (v as CheckoutAttempt).requestId === 'string'
    ) {
      return v as CheckoutAttempt;
    }
  } catch {
    // fall through
  }
  return null;
}
