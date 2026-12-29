import { makeJpeg } from '@/test-jpeg';
import { publicUrl, sellerClient } from '@/test-seller';

import type { FarmRow, ProductRow } from './mappers';
import {
  deleteProduct,
  fetchMyFarm,
  fetchMyProducts,
  saveFarm,
  saveProduct,
  setProductInStock,
  validateFarm,
  validateProduct,
  type FarmInput,
} from './seller';
import type { OwnFarm, Product } from './types';

const FARM = '11111111-1111-4111-8111-111111111111';
const USER = 'u-seller';

const farmRow: FarmRow = {
  id: FARM,
  name: 'Moja farma',
  town: 'Danilovgrad',
  lat: 42.553,
  lng: 19.105,
  logo_url: null,
  cover_url: null,
  description: '',
  pickup_address: 'Brdo bb',
  pickup_hours: 'Sub 9–13',
  pickup_days: [6],
  pickup_from_hour: 9,
  pickup_to_hour: 13,
  approved: false,
};
const productRow: ProductRow = {
  id: 'p1',
  farm_id: FARM,
  name: 'Med',
  category: 'honey',
  price_cents: 950,
  unit: 'tegla',
  photo_url: publicUrl(`${FARM}/product-old.jpg`),
  in_stock: true,
};
const ownFarm = (over: Partial<OwnFarm> = {}): OwnFarm => ({
  id: FARM,
  name: 'Moja farma',
  town: 'Danilovgrad',
  location: { lat: 42.553, lng: 19.105 },
  logoUrl: null,
  coverUrl: null,
  description: '',
  pickupAddress: 'Brdo bb',
  pickupHours: 'Sub 9–13',
  pickup: { days: [6], fromHour: 9, toHour: 13 },
  approved: false,
  ...over,
});
const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1',
  farmId: FARM,
  name: 'Med',
  category: 'honey',
  priceCents: 950,
  unit: 'tegla',
  photoUrl: publicUrl(`${FARM}/product-old.jpg`),
  inStock: true,
  ...over,
});

const farmInput: FarmInput = {
  name: ' Moja farma ',
  town: 'Danilovgrad',
  location: { lat: 42.553, lng: 19.105 },
  pickupAddress: 'Brdo bb',
  pickup: { days: [6, 1, 2, 3], fromHour: 9, toHour: 13 },
};

describe('validateFarm', () => {
  it('accepts a complete form', () => expect(validateFarm(farmInput)).toBeNull());

  it.each([
    [{ name: ' ' }, 'naziv'],
    [{ town: '' }, 'mjesto'],
    [{ location: null }, 'Izaberi lokaciju'],
    [{ pickupAddress: '' }, 'adresu'],
    [{ pickup: { days: [], fromHour: 9, toHour: 13 } }, 'dan'],
    [{ pickup: { days: [1], fromHour: 13, toHour: 9 } }, 'Sati'],
    [{ pickup: { days: [1], fromHour: 9, toHour: 9 } }, 'Sati'],
  ])('refuses %j', (over, part) => {
    expect(validateFarm({ ...farmInput, ...over })).toContain(part);
  });
});

describe('fetching', () => {
  it('reads the farm of the signed-in seller, waiting for approval', async () => {
    const { client, calls } = sellerClient({ 'farms.select': { data: farmRow } });
    const farm = await fetchMyFarm(client, USER);
    expect(farm).toMatchObject({
      id: FARM,
      approved: false,
      location: { lat: 42.553, lng: 19.105 },
    });
    expect(calls[0].filters).toContainEqual(['owner_id', USER]);
  });

  it('returns null when the seller has no farm yet, and throws on a failed request', async () => {
    expect(await fetchMyFarm(sellerClient().client, USER)).toBeNull();
    const { client } = sellerClient({ 'farms.select': { error: { message: 'down' } } });
    await expect(fetchMyFarm(client, USER)).rejects.toThrow('down');
  });

  it('reads the products of the farm', async () => {
    const { client, calls } = sellerClient({ 'products.select': { data: [productRow] } });
    expect((await fetchMyProducts(client, FARM))[0]).toMatchObject({ id: 'p1', priceCents: 950 });
    expect(calls[0].filters).toContainEqual(['farm_id', FARM]);
  });
});

describe('saveFarm', () => {
  it('creates the farm for the owner without ever sending "approved"', async () => {
    const { client, calls } = sellerClient({ 'farms.insert': { data: farmRow } });
    const { farm, imageError } = await saveFarm(client, USER, null, farmInput);
    expect(farm.approved).toBe(false);
    expect(imageError).toBeNull();
    expect(calls[0]).toMatchObject({ op: 'insert' });
    expect(calls[0].payload).toEqual({
      owner_id: USER,
      name: 'Moja farma',
      town: 'Danilovgrad',
      lat: 42.553,
      lng: 19.105,
      pickup_address: 'Brdo bb',
      pickup_hours: 'Pon–Sri, Sub 9–13',
      pickup_days: [1, 2, 3, 6],
      pickup_from_hour: 9,
      pickup_to_hour: 13,
    });
    expect(calls[0].payload).not.toHaveProperty('approved');
  });

  it('updates an existing farm by id (the owner cannot be changed)', async () => {
    const { client, calls } = sellerClient({
      'farms.update': { data: { ...farmRow, approved: true } },
    });
    await saveFarm(client, USER, ownFarm({ approved: true }), farmInput);
    expect(calls[0]).toMatchObject({ op: 'update', filters: [['id', FARM]] });
    expect(calls[0].payload).not.toHaveProperty('owner_id');
    expect(calls[0].payload).not.toHaveProperty('approved');
  });

  it('refuses an invalid form before any request', async () => {
    const { client, calls } = sellerClient();
    await expect(saveFarm(client, USER, null, { ...farmInput, name: '' })).rejects.toThrow('naziv');
    expect(calls).toHaveLength(0);
  });

  it('saves the farm first, then uploads pictures into its folder and replaces the old one', async () => {
    const oldLogo = publicUrl(`${FARM}/logo-old.jpg`);
    const { client, calls, uploads, removed } = sellerClient({
      'farms.update': (c) => ({
        data: { ...farmRow, logo_url: (c.payload as { logo_url?: string }).logo_url ?? oldLogo },
      }),
    });
    const { farm, imageError } = await saveFarm(
      client,
      USER,
      ownFarm({ logoUrl: oldLogo }),
      farmInput,
      { logo: { bytes: makeJpeg() } },
    );
    expect(imageError).toBeNull();
    expect(uploads[0].path).toMatch(new RegExp(`^${FARM}/logo-`));
    expect(calls.map((c) => c.op)).toEqual(['update', 'update']); // row first, then the picture link
    expect(calls[1].payload).toEqual({ logo_url: publicUrl(uploads[0].path) });
    expect(farm.logoUrl).toBe(publicUrl(uploads[0].path));
    expect(removed).toEqual([[`${FARM}/logo-old.jpg`]]); // the replaced file is deleted
  });

  it('keeps the saved farm and reports a picture that failed', async () => {
    const { client } = sellerClient(
      { 'farms.insert': { data: farmRow } },
      { uploadError: { message: 'Failed to fetch' } },
    );
    const { farm, imageError } = await saveFarm(client, USER, null, farmInput, {
      cover: { bytes: makeJpeg() },
    });
    expect(farm.id).toBe(FARM);
    expect(imageError).toContain('Slika nije poslata');
  });

  it('deletes a new file again when the farm row could not be updated with its link', async () => {
    let n = 0;
    const { client, uploads, removed } = sellerClient({
      'farms.update': () => (++n === 1 ? { data: farmRow } : { error: { message: 'boom' } }),
    });
    const { imageError } = await saveFarm(client, USER, ownFarm(), farmInput, {
      logo: { bytes: makeJpeg() },
    });
    expect(imageError).toContain('nije sačuvana');
    expect(removed).toEqual([[uploads[0].path]]); // nothing is left in the bucket
  });

  it('turns a database refusal into a message', async () => {
    const { client } = sellerClient({
      'farms.insert': { error: { message: 'dup', code: '23505' } },
    });
    await expect(saveFarm(client, USER, null, farmInput)).rejects.toThrow('Već imaš farmu');
  });
});

describe('validateProduct', () => {
  const ok = { name: 'Med', category: 'honey' as const, priceCents: 950, unit: 'tegla' };
  it('needs a photo, name, category, price and unit', () => {
    expect(validateProduct(ok, true)).toBeNull();
    expect(validateProduct(ok, false)).toContain('fotografiju');
    expect(validateProduct({ ...ok, name: ' ' }, true)).toContain('naziv');
    expect(validateProduct({ ...ok, name: 'x'.repeat(61) }, true)).toContain('predug');
    expect(validateProduct({ ...ok, category: null }, true)).toContain('kategoriju');
    expect(validateProduct({ ...ok, priceCents: null }, true)).toContain('cijenu');
    expect(validateProduct({ ...ok, unit: '' }, true)).toContain('jedinicu');
  });
});

describe('saveProduct', () => {
  const input = { name: ' Med ', category: 'honey' as const, priceCents: 950, unit: ' tegla ' };

  it('uploads the picture first, then adds the product with its link', async () => {
    const { client, calls, uploads } = sellerClient({ 'products.insert': { data: productRow } });
    await saveProduct(client, FARM, null, input, { bytes: makeJpeg() });
    expect(uploads[0].path).toMatch(new RegExp(`^${FARM}/product-`));
    expect(calls[0].payload).toEqual({
      farm_id: FARM,
      name: 'Med',
      category: 'honey',
      price_cents: 950,
      unit: 'tegla',
      photo_url: publicUrl(uploads[0].path),
    });
  });

  it('a new product needs a photo', async () => {
    const { client, calls } = sellerClient();
    await expect(saveProduct(client, FARM, null, input, null)).rejects.toThrow('fotografiju');
    expect(calls).toHaveLength(0);
  });

  it('deletes the new file again when the product could not be saved', async () => {
    const { client, uploads, removed } = sellerClient({
      'products.insert': { error: { message: 'boom' } },
    });
    await expect(saveProduct(client, FARM, null, input, { bytes: makeJpeg() })).rejects.toThrow(
      'Proizvod nije sačuvan',
    );
    expect(removed).toEqual([[uploads[0].path]]);
  });

  it('replacing the picture deletes the old file; keeping it does not touch storage', async () => {
    const a = sellerClient({ 'products.update': { data: productRow } });
    await saveProduct(a.client, FARM, product(), input, { bytes: makeJpeg() });
    expect(a.removed).toEqual([[`${FARM}/product-old.jpg`]]);
    expect(a.calls[0].payload).toHaveProperty('photo_url');

    const b = sellerClient({ 'products.update': { data: productRow } });
    await saveProduct(b.client, FARM, product(), input, null);
    expect(b.uploads).toHaveLength(0);
    expect(b.removed).toHaveLength(0);
    expect(b.calls[0].payload).not.toHaveProperty('photo_url');
  });

  it('keeps the old picture when the edit fails', async () => {
    const { client, removed, uploads } = sellerClient({
      'products.update': { error: { message: 'boom', code: '42501' } },
    });
    await expect(
      saveProduct(client, FARM, product(), input, { bytes: makeJpeg() }),
    ).rejects.toThrow('Nemaš pravo');
    expect(removed).toEqual([[uploads[0].path]]); // only the new file goes, never the old one
  });
});

describe('stock and delete', () => {
  it('switches Ima / Nema with a single column update', async () => {
    const { client, calls } = sellerClient();
    await setProductInStock(client, 'p1', false);
    expect(calls[0]).toMatchObject({
      op: 'update',
      payload: { in_stock: false },
      filters: [['id', 'p1']],
    });
  });

  it('deletes the product, then its picture from the bucket', async () => {
    const { client, calls, removed } = sellerClient();
    await deleteProduct(client, product());
    expect(calls[0]).toMatchObject({ op: 'delete', filters: [['id', 'p1']] });
    expect(removed).toEqual([[`${FARM}/product-old.jpg`]]);
  });

  it('keeps the picture when the delete was refused', async () => {
    const { client, removed } = sellerClient({ 'products.delete': { error: { message: 'no' } } });
    await expect(deleteProduct(client, product())).rejects.toThrow();
    expect(removed).toHaveLength(0);
  });
});
