import { makeJpeg } from '@/test-jpeg';
import { lost, publicUrl, refused, sellerClient, serverError } from '@/test-seller';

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
  type SaveAttempt,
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

const payloadPhoto = (c: { payload?: unknown }) => (c.payload as { photo_url: string }).photo_url;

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
      'farms.update': () => (++n === 1 ? { data: farmRow } : refused('42501', 400)),
    });
    const { imageError } = await saveFarm(client, USER, ownFarm(), farmInput, {
      logo: { bytes: makeJpeg() },
    });
    expect(imageError).toContain('nije sačuvana');
    expect(removed).toEqual([[uploads[0].path]]); // nothing is left in the bucket
  });

  it('turns a database refusal into a message', async () => {
    const { client } = sellerClient({
      'farms.insert': refused('23505', 409),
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
      'products.insert': refused('23514', 400), // a check constraint, say
    });
    await expect(saveProduct(client, FARM, null, input, { bytes: makeJpeg() })).rejects.toThrow(
      'Proizvod nije sačuvan',
    );
    expect(removed).toEqual([[uploads[0].path]]);
  });

  it('replacing the picture deletes the old file; keeping it does not touch storage', async () => {
    const a = sellerClient({
      'products.update': (c) => ({ data: { ...productRow, photo_url: payloadPhoto(c) } }),
    });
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
      'products.update': refused(),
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

// --- Lost answers --------------------------------------------------------------------------------
// A write whose answer never arrived may still have gone through. The new picture must then stay,
// the row is read again, and a repeated save must not add a second product.

const photoOf = (c: { filters: [string, unknown][] }) =>
  c.filters.find(([k]) => k === 'photo_url')?.[1] as string;
const rowWith = (photo_url: string, over: Partial<ProductRow> = {}): ProductRow => ({
  ...productRow,
  photo_url,
  ...over,
});
const savedInput = { name: 'Med', category: 'honey' as const, priceCents: 950, unit: 'tegla' };

describe('saveProduct when the answer is lost', () => {
  it.each([
    ['the connection dropped', lost],
    ['the server answered 503', serverError(503)],
    ['the server answered 504', serverError(504)],
    ['the request timed out (408)', serverError(408)],
  ])('%s, but the row was written: it is found, nothing is deleted', async (_n, answer) => {
    const { client, calls, uploads, removed } = sellerClient({
      'products.insert': answer,
      'products.select': (c) => ({ data: rowWith(photoOf(c)) }),
    });
    const saved = await saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() });
    expect(saved.photoUrl).toBe(publicUrl(uploads[0].path));
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1);
    expect(calls.find((c) => c.op === 'select')!.filters).toEqual([
      ['farm_id', FARM],
      ['photo_url', publicUrl(uploads[0].path)],
    ]);
    expect(removed).toEqual([]); // the new picture is the product's picture
  });

  it('a thrown error is treated like a lost answer, not like a refusal', async () => {
    const { client, removed } = sellerClient({
      'products.insert': () => {
        throw new Error('socket hang up');
      },
      'products.select': (c) => ({ data: rowWith(photoOf(c)) }),
    });
    await saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() });
    expect(removed).toEqual([]);
  });

  it('keeps the picture when the row is not there; the next press reuses it and adds one product', async () => {
    let inserts = 0;
    let written: ProductRow | null = null;
    const { client, calls, uploads, removed } = sellerClient({
      'products.insert': (c) => {
        inserts += 1;
        if (inserts === 1) return lost; // the first send really did not arrive
        written = rowWith((c.payload as { photo_url: string }).photo_url);
        return { data: written };
      },
      'products.select': () => ({ data: written }),
    });
    const attempt: SaveAttempt = {};
    const image = { bytes: makeJpeg() };

    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Proizvod nije sačuvan',
    );
    expect(removed).toEqual([]); // not deleted: the write may still arrive

    const saved = await saveProduct(client, FARM, null, savedInput, image, attempt);
    expect(saved.id).toBe('p1');
    expect(uploads).toHaveLength(1); // the same file, not a second upload
    expect(inserts).toBe(2);
    expect(removed).toEqual([]);
    expect(attempt).toEqual({ bytes: undefined, url: undefined, sent: undefined }); // done
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(0);
  });

  it('does not add a second product when the first send did arrive but nobody could tell', async () => {
    let selects = 0;
    const { client, calls, uploads, removed } = sellerClient({
      'products.insert': lost,
      'products.update': (c) => ({ data: rowWith(payloadPhoto(c)) }),
      'products.select': (c) => {
        selects += 1;
        // 1st read (right after the lost answer): the connection is still down
        // 2nd read (before the repeat): the row is there, the first send had arrived
        return selects === 1 ? lost : { data: rowWith(photoOf(c)) };
      },
    });
    const attempt: SaveAttempt = {};
    const image = { bytes: makeJpeg() };

    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Ne znamo da li je proizvod sačuvan',
    );
    expect(removed).toEqual([]);

    await saveProduct(client, FARM, null, { ...savedInput, priceCents: 1000 }, image, attempt);
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1); // never a second insert
    const update = calls.filter((c) => c.op === 'update');
    expect(update).toHaveLength(1); // the repeat edits the row that is already there
    expect(update[0].filters).toEqual([['id', 'p1']]);
    expect(update[0].payload).toMatchObject({ price_cents: 1000 });
    expect(uploads).toHaveLength(1);
    expect(removed).toEqual([]);
  });

  it('does not insert blindly when the row cannot be looked up before a repeat', async () => {
    const { client, calls } = sellerClient({
      'products.insert': lost,
      'products.select': lost,
    });
    const attempt: SaveAttempt = {};
    const image = { bytes: makeJpeg() };
    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Ne znamo da li je proizvod sačuvan',
    );
    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Ne znamo da li je proizvod sačuvan',
    );
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1);
  });

  it('a refusal deletes the new file and the next press uploads a fresh one', async () => {
    const { client, uploads, removed } = sellerClient({ 'products.insert': refused() });
    const attempt: SaveAttempt = {};
    const image = { bytes: makeJpeg() };
    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Nemaš pravo',
    );
    expect(removed).toEqual([[uploads[0].path]]);
    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow();
    expect(uploads).toHaveLength(2);
  });

  it('an edit with a new picture: lost answer, row already shows the new picture -> old file goes', async () => {
    const { client, uploads, removed } = sellerClient({
      'products.update': lost,
      'products.select': () => ({ data: rowWith(publicUrl(uploads[0].path)) }),
    });
    const saved = await saveProduct(client, FARM, product(), savedInput, { bytes: makeJpeg() });
    expect(saved.photoUrl).toBe(publicUrl(uploads[0].path));
    expect(removed).toEqual([[`${FARM}/product-old.jpg`]]); // only the replaced file
  });

  it('an edit with a new picture: lost answer, row still shows the old one -> nothing is deleted', async () => {
    const { client, uploads, removed } = sellerClient({
      'products.update': lost,
      'products.select': { data: productRow },
    });
    await expect(
      saveProduct(client, FARM, product(), savedInput, { bytes: makeJpeg() }),
    ).rejects.toThrow('Proizvod nije sačuvan');
    expect(uploads).toHaveLength(1);
    expect(removed).toEqual([]); // neither the old file nor the new one
  });

  it('an edit without a new picture: a lost answer is read back by id', async () => {
    const { client, calls, removed } = sellerClient({
      'products.update': lost,
      'products.select': { data: rowWith(productRow.photo_url!, { price_cents: 1000 }) },
    });
    const saved = await saveProduct(
      client,
      FARM,
      product(),
      { ...savedInput, priceCents: 1000 },
      null,
    );
    expect(saved.priceCents).toBe(1000);
    expect(calls.find((c) => c.op === 'select')!.filters).toEqual([['id', 'p1']]);
    expect(removed).toEqual([]);
  });

  it('another picture chosen after an unresolved try: the earlier row is reused, no second product', async () => {
    let selects = 0;
    const { client, calls, uploads, removed } = sellerClient({
      'products.insert': lost,
      'products.update': (c) => ({ data: rowWith(payloadPhoto(c)) }),
      'products.select': (c) => {
        selects += 1;
        return selects === 1 ? lost : { data: rowWith(photoOf(c)) }; // the first send had arrived
      },
    });
    const attempt: SaveAttempt = {};
    await expect(
      saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() }, attempt),
    ).rejects.toThrow();
    const first = uploads[0].path;

    const saved = await saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() }, attempt);
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1);
    expect(uploads).toHaveLength(2);
    expect(saved.photoUrl).toBe(publicUrl(uploads[1].path));
    expect(removed).toEqual([[first]]); // the abandoned first picture goes, the row keeps the second
  });
});

describe('saveFarm when the answer is lost', () => {
  const input = farmInput;
  const mine = { ...farmRow, name: 'Moja farma', pickup_days: [1, 2, 3, 6], pickup_hours: 'x' };

  it('a lost insert that did arrive is found: saved, no second insert', async () => {
    const { client, calls } = sellerClient({
      'farms.insert': lost,
      'farms.select': { data: mine },
    });
    const { farm } = await saveFarm(client, USER, null, input);
    expect(farm.id).toBe(FARM);
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1);
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(0);
  });

  it('a lost insert that did not arrive says so, and does not pretend', async () => {
    const { client } = sellerClient({ 'farms.insert': lost });
    await expect(saveFarm(client, USER, null, input)).rejects.toThrow('Farma nije sačuvana');
  });

  it('a lost insert and no way to read it back says the outcome is unknown', async () => {
    const { client } = sellerClient({ 'farms.insert': lost, 'farms.select': lost });
    await expect(saveFarm(client, USER, null, input)).rejects.toThrow('Ne znamo da li je farma');
  });

  it('a repeated insert that meets the first farm (23505) continues as an update of that farm', async () => {
    const { client, calls } = sellerClient({
      'farms.insert': refused('23505', 409),
      'farms.select': { data: farmRow },
      'farms.update': { data: farmRow },
    });
    const { farm } = await saveFarm(client, USER, null, input);
    expect(farm.id).toBe(FARM);
    expect(calls.map((c) => c.op)).toEqual(['insert', 'select', 'update']);
    expect(calls[2].filters).toEqual([['id', FARM]]);
  });

  it('a lost picture link that did arrive: the farm points at the file, the old file goes', async () => {
    const oldLogo = publicUrl(`${FARM}/logo-old.jpg`);
    let uploadedUrl = '';
    let n = 0;
    const { client, uploads, removed } = sellerClient({
      'farms.update': () => {
        n += 1;
        if (n === 1) return { data: { ...farmRow, logo_url: oldLogo } };
        uploadedUrl = publicUrl(uploads[0].path);
        return lost; // the link update was applied, but its answer never came
      },
      'farms.select': () => ({ data: { ...farmRow, logo_url: uploadedUrl } }),
    });
    const { farm, imageError } = await saveFarm(
      client,
      USER,
      ownFarm({ logoUrl: oldLogo }),
      input,
      {
        logo: { bytes: makeJpeg() },
      },
    );
    expect(imageError).toBeNull();
    expect(farm.logoUrl).toBe(publicUrl(uploads[0].path));
    expect(removed).toEqual([[`${FARM}/logo-old.jpg`]]);
  });

  it('a lost picture link that did not arrive: the new file is kept, the user is told', async () => {
    let n = 0;
    const { client, removed } = sellerClient({
      'farms.update': () => (++n === 1 ? { data: farmRow } : lost),
      'farms.select': { data: farmRow },
    });
    const { imageError } = await saveFarm(client, USER, ownFarm(), input, {
      cover: { bytes: makeJpeg() },
    });
    expect(imageError).toContain('Slika nije sačuvana');
    expect(removed).toEqual([]);
  });

  it('a lost picture link and no way to read the farm: the file is kept', async () => {
    let n = 0;
    const { client, removed } = sellerClient({
      'farms.update': () => (++n === 1 ? { data: farmRow } : serverError(502)),
      'farms.select': lost,
    });
    const { imageError } = await saveFarm(client, USER, ownFarm(), input, {
      cover: { bytes: makeJpeg() },
    });
    expect(imageError).toContain('Ne znamo da li je slika');
    expect(removed).toEqual([]);
  });
});

// --- Several failures in a row -------------------------------------------------------------------
// A small database that remembers its rows and can "apply the write, then lose the answer". The
// failures that matter come after the first one, so scripted single answers are not enough.

type Mode = 'ok' | 'lostApplied' | 'lostNotApplied' | 'refused';

function productStore(
  script: (op: 'insert' | 'update', n: number) => Mode,
  rows: ProductRow[] = [],
) {
  const net = { reads: true }; // false = reading the row back fails too
  const count = { insert: 0, update: 0 };
  const answer = (mode: Mode, apply: () => ProductRow) => {
    if (mode === 'refused') return refused('42501', 401);
    if (mode === 'lostNotApplied') return lost;
    const row = apply();
    return mode === 'ok' ? { data: row } : lost;
  };
  const results = {
    'products.insert': (c: { payload?: unknown }) =>
      answer(script('insert', ++count.insert), () => {
        const row = {
          ...productRow,
          id: `p${rows.length + 1}`,
          ...(c.payload as object),
        } as ProductRow;
        rows.push(row);
        return row;
      }),
    'products.update': (c: { payload?: unknown; filters: [string, unknown][] }) =>
      answer(script('update', ++count.update), () => {
        const row = rows.find((r) => r.id === c.filters.find(([k]) => k === 'id')![1])!;
        return Object.assign(row, c.payload);
      }),
    'products.select': (c: { filters: [string, unknown][] }) => {
      if (!net.reads) return lost;
      const by = Object.fromEntries(c.filters);
      const row = rows.find((r) => (by.id ? r.id === by.id : r.photo_url === by.photo_url));
      return { data: row ?? null };
    },
  };
  return { rows, count, net, results };
}

const uploadFails = (bucket: { upload: jest.Mock }) =>
  bucket.upload.mockResolvedValueOnce({ data: null, error: { message: 'down' } });

describe('saveProduct: a second failure after a lost first answer', () => {
  // press 1 added the row, but nobody saw the answer and reading it back failed too
  const firstPressLost = async (
    store: ReturnType<typeof productStore>,
    h: ReturnType<typeof sellerClient>,
    attempt: SaveAttempt,
    image: { bytes: Uint8Array },
  ) => {
    store.net.reads = false;
    await expect(saveProduct(h.client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Ne znamo da li je proizvod sačuvan',
    );
    store.net.reads = true;
  };

  it('A1: the next upload fails, a later press still edits the first row (one product in total)', async () => {
    const store = productStore((op) => (op === 'insert' ? 'lostApplied' : 'ok'));
    const h = sellerClient(store.results);
    const attempt: SaveAttempt = {};
    await firstPressLost(store, h, attempt, { bytes: makeJpeg() });

    const second = { bytes: makeJpeg() };
    uploadFails(h.bucket);
    await expect(saveProduct(h.client, FARM, null, savedInput, second, attempt)).rejects.toThrow();
    await saveProduct(h.client, FARM, null, savedInput, second, attempt);

    expect(store.count.insert).toBe(1);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0].photo_url).toBe(publicUrl(h.uploads[1].path));
    expect(h.removed).toEqual([[h.uploads[0].path]]); // only the replaced first picture
  });

  it('A2: the edit of that row is lost and never arrives, a later press still edits it', async () => {
    const store = productStore((op, n) =>
      op === 'insert' ? 'lostApplied' : n === 1 ? 'lostNotApplied' : 'ok',
    );
    const h = sellerClient(store.results);
    const attempt: SaveAttempt = {};
    await firstPressLost(store, h, attempt, { bytes: makeJpeg() });

    const second = { bytes: makeJpeg() };
    await expect(saveProduct(h.client, FARM, null, savedInput, second, attempt)).rejects.toThrow(
      'Proizvod nije sačuvan',
    );
    expect(h.removed).toEqual([]); // nothing deleted while it is unclear
    await saveProduct(h.client, FARM, null, savedInput, second, attempt);

    expect(store.count.insert).toBe(1);
    expect(store.rows).toHaveLength(1);
    expect(h.uploads).toHaveLength(2); // the second picture was uploaded once
    expect(store.rows[0].photo_url).toBe(publicUrl(h.uploads[1].path));
    expect(h.removed).toEqual([[h.uploads[0].path]]);
  });

  it('A3: the edit of that row is refused (expired session), a later press still edits it', async () => {
    const store = productStore((op, n) =>
      op === 'insert' ? 'lostApplied' : n === 1 ? 'refused' : 'ok',
    );
    const h = sellerClient(store.results);
    const attempt: SaveAttempt = {};
    await firstPressLost(store, h, attempt, { bytes: makeJpeg() });

    const second = { bytes: makeJpeg() };
    await expect(saveProduct(h.client, FARM, null, savedInput, second, attempt)).rejects.toThrow(
      'Nemaš pravo',
    );
    await saveProduct(h.client, FARM, null, savedInput, second, attempt);

    expect(store.count.insert).toBe(1);
    expect(store.rows).toHaveLength(1);
    expect(store.rows[0].photo_url).toBe(publicUrl(h.uploads[2].path)); // refused file replaced by a new one
    expect(h.removed).toContainEqual([h.uploads[1].path]); // the refused upload is thrown away
    expect(h.removed).toContainEqual([h.uploads[0].path]); // and the replaced first picture
    expect(h.removed).not.toContainEqual([h.uploads[2].path]);
  });

  it.each([
    ['reading it back works', true],
    ['reading it back fails too', false],
  ])(
    'B: an edit arrived but its answer was lost, a second press is refused; %s -> the live picture stays',
    async (_n, reads) => {
      const store = productStore(
        (_op, n) => (n === 1 ? 'lostApplied' : 'refused'),
        [{ ...productRow }],
      );
      const h = sellerClient(store.results);
      const attempt: SaveAttempt = {};
      const image = { bytes: makeJpeg() };
      store.net.reads = false;
      await expect(
        saveProduct(h.client, FARM, product(), savedInput, image, attempt),
      ).rejects.toThrow();
      store.net.reads = reads;
      await expect(
        saveProduct(h.client, FARM, product(), savedInput, image, attempt),
      ).rejects.toThrow('Nemaš pravo');

      expect(store.rows[0].photo_url).toBe(publicUrl(h.uploads[0].path)); // the row points at the new file
      expect(h.removed).not.toContainEqual([h.uploads[0].path]); // ... and that file is still there
      expect(h.uploads).toHaveLength(1);
    },
  );
});

// --- Unique index on (farm_id, photo_url): error 23505 ---------------------------------------------
// A product with this very picture is already in the farm. For an insert that means "this product
// exists": read that row and edit it. Its picture is in use, so it is never deleted.

const duplicate = { error: { message: 'duplicate key', code: '23505' }, status: 409 };

describe('saveProduct: 23505 (a product with this picture already exists)', () => {
  /** An insert that meets a row written earlier with the same picture (a send that was still in flight). */
  const meetsEarlierRow = (over: { reads?: () => unknown } = {}) => {
    let stored: ProductRow | null = null;
    const h = sellerClient({
      'products.insert': (c) => {
        stored = rowWith(payloadPhoto(c), { id: 'p7', name: 'Stari naziv', price_cents: 100 });
        return duplicate;
      },
      'products.update': (c) => ({ data: Object.assign(stored!, c.payload) }),
      'products.select': (c) =>
        (over.reads?.() as never) ?? {
          data: stored && stored.photo_url === photoOf(c) ? stored : null,
        },
    });
    return h;
  };

  it('reads that row, edits it with the current form, and keeps the picture', async () => {
    const { client, calls, uploads, removed } = meetsEarlierRow();
    const saved = await saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() });

    expect(saved).toMatchObject({ id: 'p7', name: 'Med', priceCents: 950 }); // the form's values won
    expect(saved.photoUrl).toBe(publicUrl(uploads[0].path));
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1); // one insert, no second try
    const update = calls.filter((c) => c.op === 'update');
    expect(update).toHaveLength(1);
    expect(update[0].filters).toEqual([['id', 'p7']]);
    expect(update[0].payload).toMatchObject({ name: 'Med', price_cents: 950, unit: 'tegla' });
    expect(removed).toEqual([]); // the picture belongs to that product
    expect(uploads).toHaveLength(1);
  });

  it('when that row cannot be read, the picture and the attempt stay; the next press edits the row', async () => {
    let down = true;
    const { client, calls, uploads, removed } = meetsEarlierRow({
      reads: () => (down ? lost : undefined),
    });
    const attempt: SaveAttempt = {};
    const image = { bytes: makeJpeg() };

    await expect(saveProduct(client, FARM, null, savedInput, image, attempt)).rejects.toThrow(
      'Ne znamo da li je proizvod sačuvan',
    );
    expect(removed).toEqual([]);
    expect(attempt.url).toBeDefined(); // the next press reuses the picture

    down = false;
    const saved = await saveProduct(client, FARM, null, savedInput, image, attempt);
    expect(saved.id).toBe('p7');
    expect(uploads).toHaveLength(1); // not uploaded again
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1); // not inserted again
    expect(removed).toEqual([]);
  });

  it('when no row is found, the picture and the attempt stay and nothing is claimed', async () => {
    const { client, uploads, removed } = sellerClient({
      'products.insert': duplicate,
      'products.select': { data: null },
    });
    const attempt: SaveAttempt = {};
    await expect(
      saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() }, attempt),
    ).rejects.toThrow('Proizvod nije sačuvan');
    expect(removed).toEqual([]);
    expect(uploads).toHaveLength(1);
    expect(attempt.url).toBe(publicUrl(uploads[0].path));
  });

  it('if editing that row is refused, its picture still is not deleted', async () => {
    let stored: ProductRow | null = null;
    const { client, removed } = sellerClient({
      'products.insert': (c) => ((stored = rowWith(payloadPhoto(c), { id: 'p7' })), duplicate),
      'products.update': refused('42501', 403),
      'products.select': () => ({ data: stored }),
    });
    await expect(
      saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() }),
    ).rejects.toThrow('Nemaš pravo');
    expect(removed).toEqual([]);
  });

  it('an edit that meets 23505 (another product holds the picture) keeps that picture too', async () => {
    const { client, removed } = sellerClient({ 'products.update': duplicate });
    await expect(
      saveProduct(client, FARM, product(), savedInput, { bytes: makeJpeg() }),
    ).rejects.toThrow('Proizvod nije sačuvan');
    expect(removed).toEqual([]); // not the new file (in use elsewhere), not the old one (the edit failed)
  });

  it('any other refusal still deletes the new file, as before', async () => {
    const { client, removed, uploads } = sellerClient({
      'products.insert': refused('23514', 400),
    });
    await expect(
      saveProduct(client, FARM, null, savedInput, { bytes: makeJpeg() }),
    ).rejects.toThrow();
    expect(removed).toEqual([[uploads[0].path]]);
  });
});
