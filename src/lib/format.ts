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

/** "9,50" or "9.5" → 950 cents. Null when it is not a price between 0,01 and 10 000,00 €. */
export function parseEurToCents(input: string): number | null {
  const t = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null;
  const cents = Math.round(Number(t) * 100);
  return cents >= 1 && cents <= 1_000_000 ? cents : null;
}

/** 950 → "9,50" (for an input field, no currency sign). */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}
