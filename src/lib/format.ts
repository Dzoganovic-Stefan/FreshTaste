const eur = new Intl.NumberFormat('sr-Latn-ME', {
  style: 'currency',
  currency: 'EUR',
});

/** Price in cents → "4,50 €". Cents avoid floating point rounding in totals. */
export function formatEur(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error('cents must be an integer');
  return eur.format(cents / 100);
}

/** Distance in km → "800 m" under 1 km, otherwise "2,4 km". */
export function formatKm(km: number): string {
  if (km < 0 || !Number.isFinite(km)) throw new Error('invalid distance');
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1).replace('.', ',')} km`;
}
