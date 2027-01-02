// The limits the database enforces (supabase/migrations/20270101120000_limits.sql) and what the app
// says when one is hit. db-parity.test.ts keeps the numbers and the names the same as in the SQL.

export const FARM_NAME_MAX = 60;
export const TOWN_MAX = 60;
export const ADDRESS_MAX = 120;
export const PICKUP_HOURS_MAX = 60;
export const FARM_DESCRIPTION_MAX = 1000;
export const PRODUCT_NAME_MAX = 60;
export const UNIT_MAX = 40;
export const DISPLAY_NAME_MAX = 60;

export const PENDING_ORDERS_MAX = 10;
export const DAILY_ORDERS_MAX = 30;
export const PRODUCTS_PER_FARM_MAX = 100;
export const PICTURES_PER_FARM_MAX = 150;

export const PICTURE_LIMIT_MESSAGE = `Farma već ima ${PICTURES_PER_FARM_MAX} slika, pa nova ne može da se doda. Obriši neki proizvod sa slikom pa pokušaj ponovo. Ništa od upisanog nije izgubljeno.`;

const LINK_MESSAGE = 'Slika nije prihvaćena: dozvoljene su samo slike ove farme.';

/** [what the database error contains, what the screen says] */
const MESSAGES: [string, string][] = [
  [
    'limit: pending orders',
    `Možeš imati najviše ${PENDING_ORDERS_MAX} narudžbi koje čekaju potvrdu farme, računajući i ove iz korpe. Sačekaj odgovor farme ili otkaži neku. Korpa je sačuvana.`,
  ],
  [
    'limit: daily orders',
    `Možeš napraviti najviše ${DAILY_ORDERS_MAX} narudžbi u 24 sata (računaju se i otkazane). Pokušaj kasnije. Korpa je sačuvana.`,
  ],
  [
    'limit: products per farm',
    `Farma može imati najviše ${PRODUCTS_PER_FARM_MAX} proizvoda. Obriši neki pa dodaj novi. Upisani podaci su sačuvani.`,
  ],
  ['limit: pictures per farm', PICTURE_LIMIT_MESSAGE],
  ['farms_name_len', `Naziv farme je predug (najviše ${FARM_NAME_MAX} znakova).`],
  ['farms_town_len', `Mjesto je predugačko (najviše ${TOWN_MAX} znakova).`],
  ['farms_address_len', `Adresa je predugačka (najviše ${ADDRESS_MAX} znakova).`],
  ['farms_hours_len', `Opis sati preuzimanja je predug (najviše ${PICKUP_HOURS_MAX} znakova).`],
  ['farms_description_len', `Opis farme je predug (najviše ${FARM_DESCRIPTION_MAX} znakova).`],
  ['products_name_len', `Naziv je predug (najviše ${PRODUCT_NAME_MAX} znakova).`],
  ['products_unit_len', `Jedinica je predugačka (najviše ${UNIT_MAX} znakova).`],
  ['profiles_display_name_len', `Ime je predugačko (najviše ${DISPLAY_NAME_MAX} znakova).`],
  ['farms_logo_url_ours', LINK_MESSAGE],
  ['farms_cover_url_ours', LINK_MESSAGE],
  ['products_photo_url_ours', LINK_MESSAGE],
];

/** The message for a refusal that comes from one of the limits; null for any other error. */
export function limitMessage(e: { message: string }): string | null {
  const m = e.message.toLowerCase();
  return MESSAGES.find(([needle]) => m.includes(needle))?.[1] ?? null;
}
