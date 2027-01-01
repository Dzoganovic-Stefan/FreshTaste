import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';

import CartScreen from '@/app/(tabs)/cart';
import LoginScreen from '@/app/login';
import MyFarmScreen from '@/app/seller/farm';
import ProductFormScreen from '@/app/seller/product';
import * as limits from '@/data/limits';
import type { FarmRow } from '@/data/mappers';
import { orderErrorMessage } from '@/data/orders';
import {
  farmErrorMessage,
  productErrorMessage,
  validateFarm,
  validateProduct,
  type FarmInput,
} from '@/data/seller';
import { storageErrorMessage } from '@/lib/images';
import { pickupLabel } from '@/lib/pickup';
import { SellerProvider } from '@/state/seller';
import { makeJpeg, toBase64 } from '@/test-jpeg';
import { sellerClient } from '@/test-seller';
import { buyer, fakeClient, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';
import { SellerGate } from '@/ui/seller-gate';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    router: {
      push: jest.fn(),
      replace: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
      canGoBack: () => false,
    },
    useLocalSearchParams: jest.fn(() => ({})),
    useFocusEffect: (effect: () => void | (() => void)) =>
      jest.requireActual('@/test-focus').useFocusEffect(effect),
    Redirect: ({ href }: { href: string }) => <Text>{`REDIRECT ${href}`}</Text>,
  };
});
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: jest.fn(() => {
      const ctx = {
        resize: () => ctx,
        renderAsync: async () => ({
          saveAsync: async () => ({ uri: 'file:///out.jpg', base64: mockOutput() }),
        }),
      };
      return ctx;
    }),
  },
}));
let mockOutput = () => '';

// Thursday 10 Dec 2026, 10:00
beforeAll(() =>
  jest.useFakeTimers({
    now: new Date(2026, 11, 10, 10),
    doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'nextTick', 'queueMicrotask'],
  }),
);
afterAll(() => jest.useRealTimers());
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  mockOutput = () => toBase64(makeJpeg({ exif: true }));
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file:///pick.jpg', width: 800, height: 600, mimeType: 'image/jpeg' }],
  } as never);
});

const value = (label: string) =>
  (screen.getByLabelText(label) as unknown as { props: { value: string } }).props.value;

const FARM = '11111111-1111-4111-8111-111111111111';
const farmRow: FarmRow = {
  id: FARM,
  name: 'Pčelinjak Brdo',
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
  approved: true,
};

const renderSeller = (ui: React.ReactElement, client: ReturnType<typeof sellerClient>['client']) =>
  renderApp(
    <SellerGate>
      <SellerProvider>{ui}</SellerProvider>
    </SellerGate>,
    undefined,
    { client, ...seller },
  );

async function fillNewProduct() {
  await screen.findByLabelText('Naziv');
  await fireEvent.press(screen.getByRole('button', { name: 'Iz galerije' }));
  await screen.findByLabelText('Fotografija proizvoda: izabrana');
  await fireEvent.changeText(screen.getByLabelText('Naziv'), 'Novi med');
  await fireEvent.press(screen.getByRole('button', { name: 'Kategorija: Med' }));
  await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,50');
  await fireEvent.changeText(screen.getByLabelText('Jedinica'), 'kg');
  await fireEvent.press(screen.getByRole('button', { name: 'Dodaj proizvod' }));
}

const expectFormKept = () => {
  expect(value('Naziv')).toBe('Novi med');
  expect(value('Cijena (€)')).toBe('9,50');
  expect(value('Jedinica')).toBe('kg');
  expect(screen.getByLabelText('Fotografija proizvoda: izabrana')).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
};

const refusal = (message: string) => ({ error: { message, code: 'P0001' }, status: 400 });

describe('product form at a limit', () => {
  it('100 products: says so, keeps everything typed, throws the uploaded picture away', async () => {
    const h = sellerClient({
      'farms.select': { data: farmRow },
      'products.insert': refusal('limit: products per farm (at most 100)'),
    });
    await renderSeller(<ProductFormScreen />, h.client);
    await fillNewProduct();
    expect(await screen.findByText(/najviše 100 proizvoda/)).toBeTruthy();
    expectFormKept();
    expect(h.removed).toEqual([[h.uploads[0].path]]);
  });

  it('150 pictures, refused with the words of the database', async () => {
    const h = sellerClient(
      { 'farms.select': { data: farmRow } },
      { uploadError: { message: 'limit: pictures per farm (at most 150)' } },
    );
    await renderSeller(<ProductFormScreen />, h.client);
    await fillNewProduct();
    expect(await screen.findByText(limits.PICTURE_LIMIT_MESSAGE)).toBeTruthy();
    expectFormKept();
    expect(h.calls.filter((c) => c.op === 'insert')).toHaveLength(0);
  });

  it.each([
    [150, limits.PICTURE_LIMIT_MESSAGE],
    [149, 'Slika nije poslata. Provjeri vezu i pokušaj ponovo.'],
  ])('refused in other words with %s files in the folder', async (files, message) => {
    const h = sellerClient(
      { 'farms.select': { data: farmRow } },
      { uploadError: { message: 'database error, code: P0001' } },
    );
    h.bucket.list.mockImplementation((async () => ({
      data: Array.from({ length: files }, (_, i) => ({ name: `f${i}.jpg` })),
      error: null,
    })) as never);
    await renderSeller(<ProductFormScreen />, h.client);
    await fillNewProduct();
    expect(await screen.findByText(message)).toBeTruthy();
    expectFormKept();
  });
});

it('farm form: a refused text keeps what was typed and says which limit it was', async () => {
  const h = sellerClient({
    'farms.select': { data: farmRow },
    'farms.update': {
      error: { message: 'violates check constraint "farms_name_len"', code: '23514' },
      status: 400,
    },
  });
  await renderSeller(<MyFarmScreen />, h.client);
  await screen.findByLabelText('Naziv farme');
  await fireEvent.changeText(screen.getByLabelText('Naziv farme'), 'Nova farma');
  await fireEvent.press(screen.getByRole('button', { name: 'Sačuvaj farmu' }));
  expect(await screen.findByText('Naziv farme je predug (najviše 60 znakova).')).toBeTruthy();
  expect(value('Naziv farme')).toBe('Nova farma');
});

describe('cart at an order limit', () => {
  it.each([
    ['limit: pending orders (at most 10)', /najviše 10 narudžbi koje čekaju/],
    ['limit: daily orders (at most 30 in 24 hours)', /najviše 30 narudžbi u 24 sata/],
  ])('%s: says it, and the cart, date and message stay', async (message, shown) => {
    const { client } = fakeClient({ rpc: { data: null, error: { message, code: 'P0001' } } });
    await renderApp(<CartScreen />, [{ productId: 'p1', qty: 2 }], { client, ...buyer });
    const day = screen.getByLabelText('Pčelinjak Brdo: pet 11.12.');
    await fireEvent.press(day);
    await fireEvent.changeText(screen.getByLabelText('Poruka farmi: Pčelinjak Brdo'), 'Stižemo');
    await fireEvent.press(screen.getByRole('button', { name: 'Naruči' }));
    expect(await screen.findByText(shown)).toBeTruthy();
    expect(screen.getByLabelText('Količina: 2')).toBeTruthy();
    expect(value('Poruka farmi: Pčelinjak Brdo')).toBe('Stižemo');
    expect(screen.getByRole('button', { name: 'Naruči' })).toBeTruthy(); // the date is still chosen
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('text fields stop at the limit and say so', () => {
  it('login name', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ mode: 'register' });
    await renderApp(<LoginScreen />, undefined, { client: fakeClient().client });
    const name = () => screen.getByLabelText('Ime') as unknown as { props: { maxLength: number } };
    expect(name().props.maxLength).toBe(60);
    await fireEvent.changeText(screen.getByLabelText('Ime'), 'a'.repeat(59));
    expect(screen.queryByText('Najviše 60 znakova.')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('Ime'), 'a'.repeat(60));
    expect(screen.getByText('Najviše 60 znakova.')).toBeTruthy();
  });

  it('farm and product fields have the database limits', async () => {
    const h = sellerClient({ 'farms.select': { data: farmRow } });
    const max = (label: string) =>
      (screen.getByLabelText(label) as unknown as { props: { maxLength: number } }).props.maxLength;
    const farm = await renderSeller(<MyFarmScreen />, h.client);
    await screen.findByLabelText('Naziv farme');
    expect([max('Naziv farme'), max('Mjesto'), max('Adresa za preuzimanje')]).toEqual([
      60, 60, 120,
    ]);
    await farm.unmount();
    await renderSeller(<ProductFormScreen />, h.client);
    await screen.findByLabelText('Naziv');
    expect([max('Naziv'), max('Jedinica')]).toEqual([60, 40]);
    await waitFor(() => expect(screen.queryByText(/Najviše \d+ znakova/)).toBeNull());
  });
});

describe('form checks: exactly at the limit passes, one over does not', () => {
  const farm: FarmInput = {
    name: 'a',
    town: 'b',
    location: { lat: 0, lng: 0 },
    pickupAddress: 'c',
    pickup: { days: [6], fromHour: 9, toHour: 13 },
  };
  it.each([
    ['name', 60],
    ['town', 60],
    ['pickupAddress', 120],
  ] as const)('farm %s: %s', (field, max) => {
    expect(validateFarm({ ...farm, [field]: 'x'.repeat(max) })).toBeNull();
    expect(validateFarm({ ...farm, [field]: 'x'.repeat(max + 1) })).toContain(`${max}`);
  });
  it.each([
    ['name', 60],
    ['unit', 40],
  ] as const)('product %s: %s', (field, max) => {
    const p = { name: 'a', category: 'honey' as const, priceCents: 1, unit: 'kg' };
    expect(validateProduct({ ...p, [field]: 'x'.repeat(max) }, true)).toBeNull();
    expect(validateProduct({ ...p, [field]: 'x'.repeat(max + 1) }, true)).toContain(`${max}`);
  });
});

it('every refusal of the database has its own message', () => {
  const generic = orderErrorMessage({ message: 'boom' });
  for (const m of ['limit: pending orders', 'limit: daily orders']) {
    expect(orderErrorMessage({ message: m, code: 'P0001' })).not.toBe(generic);
  }
  const check = (name: string) => ({
    message: `new row violates check constraint "${name}"`,
    code: '23514',
  });
  for (const n of [
    'farms_name_len',
    'farms_town_len',
    'farms_address_len',
    'farms_hours_len',
    'farms_description_len',
    'farms_logo_url_ours',
    'farms_cover_url_ours',
  ]) {
    expect(farmErrorMessage(check(n))).toBe(limits.limitMessage(check(n)));
    expect(limits.limitMessage(check(n))).toBeTruthy();
  }
  for (const n of ['products_name_len', 'products_unit_len', 'products_photo_url_ours']) {
    expect(productErrorMessage(check(n))).toBe(limits.limitMessage(check(n)));
    expect(limits.limitMessage(check(n))).toBeTruthy();
  }
  expect(limits.limitMessage(check('profiles_display_name_len'))).toContain('60');
  expect(storageErrorMessage({ message: 'limit: pictures per farm (at most 150)' })).toBe(
    limits.PICTURE_LIMIT_MESSAGE,
  );
});

it('the pickup label made from any choice of days and hours fits the database', () => {
  let longest = 0;
  for (let mask = 1; mask < 128; mask++) {
    const days = [0, 1, 2, 3, 4, 5, 6].filter((d) => mask & (1 << d));
    longest = Math.max(longest, pickupLabel({ days, fromHour: 10, toHour: 24 }).length);
  }
  expect(longest).toBeLessThanOrEqual(limits.PICKUP_HOURS_MAX);
});
