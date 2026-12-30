import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { router, useLocalSearchParams } from 'expo-router';

import MyFarmScreen from '@/app/seller/farm';
import ProductFormScreen from '@/app/seller/product';
import MyProductsScreen from '@/app/seller/products';
import type { FarmRow, ProductRow } from '@/data/mappers';
import { SellerProvider } from '@/state/seller';
import { SellerGate } from '@/ui/seller-gate';
import { asText, makeJpeg, toBase64 } from '@/test-jpeg';
import { publicUrl, sellerClient } from '@/test-seller';
import { buyer, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
    useLocalSearchParams: jest.fn(() => ({})),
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

const FARM = '11111111-1111-4111-8111-111111111111';
const farmRow = (approved: boolean): FarmRow => ({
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
  approved,
});
const productRow = (id: string, name: string, inStock = true): ProductRow => ({
  id,
  farm_id: FARM,
  name,
  category: 'honey',
  price_cents: 950,
  unit: 'tegla',
  photo_url: publicUrl(`${FARM}/product-${id}.jpg`),
  in_stock: inStock,
});

const picked = (over: Record<string, unknown> = {}) => ({
  canceled: false,
  assets: [{ uri: 'file:///pick.jpg', width: 4000, height: 3000, mimeType: 'image/jpeg', ...over }],
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  mockOutput = () => toBase64(makeJpeg({ exif: true }));
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue(picked() as never);
  jest.mocked(ImagePicker.launchCameraAsync).mockResolvedValue(picked() as never);
});

/** Everything under /seller is wrapped like the real layout. */
const renderSeller = (ui: React.ReactElement, client: ReturnType<typeof sellerClient>['client']) =>
  renderApp(
    <SellerGate>
      <SellerProvider>{ui}</SellerProvider>
    </SellerGate>,
    undefined,
    { client, ...seller },
  );

/**
 * One tap on this element, as a function that can be called twice in the same instant (fireEvent is
 * async and must be awaited one at a time, so it cannot make two taps before a re-render).
 * A React Native Pressable puts its press logic on the host View's `onClick`.
 */
const tapOf = (el: { props: Record<string, unknown> }): (() => void) => {
  const onClick = el.props.onClick;
  if (typeof onClick !== 'function') throw new Error('this element has no onClick');
  return () =>
    (onClick as (e: unknown) => void)({ nativeEvent: {}, stopPropagation() {}, persist() {} });
};

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));

describe('who may open the seller screens', () => {
  it('a buyer is sent back to the account tab and sees nothing of the screen', async () => {
    const { client } = sellerClient();
    await renderApp(
      <SellerGate>
        <SellerProvider>
          <MyFarmScreen />
        </SellerProvider>
      </SellerGate>,
      undefined,
      { client, ...buyer },
    );
    expect(screen.getByText('REDIRECT /account')).toBeTruthy();
    expect(screen.queryByText('Moja farma')).toBeNull();
  });

  it('nobody signed in is asked to sign in', async () => {
    const { client } = sellerClient();
    await renderApp(
      <SellerGate>
        <MyFarmScreen />
      </SellerGate>,
      undefined,
      { client },
    );
    await press('Prijavi se');
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/login',
      params: { next: '/account' },
    });
  });

  it('sample mode (no database) explains why there is nothing to do', async () => {
    await renderApp(
      <SellerGate>
        <MyFarmScreen />
      </SellerGate>,
    );
    expect(screen.getByText('Probni režim')).toBeTruthy();
  });

  it('a seller gets in', async () => {
    const { client } = sellerClient({ 'farms.select': { data: farmRow(true) } });
    await renderSeller(<MyFarmScreen />, client);
    expect(await screen.findByText('Odobrena')).toBeTruthy();
  });
});

describe('Moja farma', () => {
  it('a seller without a farm makes one first: both location options are always there', async () => {
    const { client } = sellerClient();
    await renderSeller(<MyFarmScreen />, client);
    expect(await screen.findByText(/Prvo napravi svoju farmu/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Uzmi moju lokaciju' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Izaberi mjesto sa liste' })).toBeTruthy();
    expect(screen.getByText(/Možda nisi na farmi dok popunjavaš podatke/)).toBeTruthy();
  });

  it('says what is missing instead of sending an incomplete farm', async () => {
    const { client, calls } = sellerClient();
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText(/Prvo napravi svoju farmu/);
    await press('Napravi farmu');
    expect(screen.getByText('Upiši naziv farme.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Naziv farme'), 'Pčelinjak Brdo');
    await press('Napravi farmu');
    expect(screen.getByText('Upiši mjesto.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Mjesto'), 'Danilovgrad');
    await press('Napravi farmu');
    expect(screen.getByText(/Izaberi lokaciju/)).toBeTruthy();
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(0);
  });

  it('creates the farm with a town from the list and says it waits for approval', async () => {
    let made = false;
    const { client, calls } = sellerClient({
      'farms.insert': () => ((made = true), { data: farmRow(false) }),
      'farms.select': () => ({ data: made ? farmRow(false) : null }),
    });
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText(/Prvo napravi svoju farmu/);
    await fireEvent.changeText(screen.getByLabelText('Naziv farme'), 'Pčelinjak Brdo');
    await fireEvent.changeText(screen.getByLabelText('Adresa za preuzimanje'), 'Brdo bb');
    await press('Izaberi mjesto sa liste');
    await press('Mjesto: Danilovgrad');
    expect(
      (screen.getByLabelText('Mjesto') as unknown as { props: { value: string } }).props.value,
    ).toBe('Danilovgrad');
    expect(screen.getByText(/središte mjesta Danilovgrad/)).toBeTruthy();
    await press('Napravi farmu');

    expect(await screen.findByText(/Čeka odobrenje: dok je ne odobrimo/)).toBeTruthy();
    const insert = calls.find((c) => c.op === 'insert')!;
    expect(insert.payload).toMatchObject({
      owner_id: seller.user.id,
      name: 'Pčelinjak Brdo',
      town: 'Danilovgrad',
      lat: 42.553,
      lng: 19.105,
      pickup_address: 'Brdo bb',
      pickup_hours: 'Sub 9–13',
    });
    expect(insert.payload).not.toHaveProperty('approved');
    expect(screen.getByLabelText('Status farme')).toBeTruthy(); // now it shows the status block
  });

  it('takes the phone location when allowed', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
      granted: true,
    } as never);
    jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 42.5, longitude: 19.1 },
    } as never);
    const { client } = sellerClient();
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText(/Prvo napravi svoju farmu/);
    await press('Uzmi moju lokaciju');
    expect(
      await screen.findByText(/Lokacija uzeta sa telefona\. \(42,500, 19,100\)|42\.500, 19\.100/),
    ).toBeTruthy();
  });

  it('when the phone location is refused it points to the list, and the list still works', async () => {
    const { client } = sellerClient();
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText(/Prvo napravi svoju farmu/);
    await press('Uzmi moju lokaciju');
    expect(await screen.findByText(/Nemam dozvolu za lokaciju/)).toBeTruthy();
    await press('Izaberi mjesto sa liste');
    await press('Mjesto: Nikšić');
    expect(screen.queryByText(/Nemam dozvolu/)).toBeNull();
    expect(screen.getByText(/središte mjesta Nikšić/)).toBeTruthy();
  });

  it.each([
    [false, 'Čeka odobrenje', /vidiš je samo ti i niko ne može da naruči/],
    [true, 'Odobrena', /Kupci vide tvoju farmu/],
  ])('shows the status of a farm (approved: %s)', async (approved, tag, text) => {
    const { client } = sellerClient({ 'farms.select': { data: farmRow(approved) } });
    await renderSeller(<MyFarmScreen />, client);
    expect(await screen.findByText(tag)).toBeTruthy();
    expect(screen.getByText(text)).toBeTruthy();
    expect(
      (screen.getByLabelText('Naziv farme') as unknown as { props: { value: string } }).props.value,
    ).toBe('Pčelinjak Brdo');
  });

  it('uploads a new logo after saving the row, and strips location data from it', async () => {
    const { client, uploads, calls } = sellerClient({
      'farms.select': { data: farmRow(true) },
      'farms.update': { data: farmRow(true) },
    });
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText('Odobrena');
    const gallery = screen.getAllByRole('button', { name: 'Iz galerije' });
    await fireEvent.press(gallery[1]); // second picker = logo
    await screen.findByLabelText('Logo farme: izabrana');
    await press('Sačuvaj farmu');
    await waitFor(() => expect(uploads).toHaveLength(1));
    expect(uploads[0].path).toMatch(new RegExp(`^${FARM}/logo-`));
    expect(asText(new Uint8Array(uploads[0].body))).not.toContain('Exif');
    expect(calls.filter((c) => c.op === 'update').length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the picture selected when its link was not saved, and sends it again on the next press', async () => {
    let updates = 0;
    const { client, uploads, calls } = sellerClient({
      'farms.select': { data: farmRow(true) }, // reading back shows no new cover
      'farms.update': (c: { payload?: unknown }) => {
        updates += 1;
        if (updates === 2) return { error: { message: 'Failed to fetch', code: '' }, status: 0 };
        const cover = (c.payload as { cover_url?: string }).cover_url;
        return { data: { ...farmRow(true), ...(cover ? { cover_url: cover } : {}) } };
      },
    });
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText('Odobrena');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Iz galerije' })[0]); // cover
    await screen.findByLabelText('Naslovna fotografija: izabrana');

    await press('Sačuvaj farmu');
    expect(await screen.findByText(/Farma je sačuvana, ali slika nije/)).toBeTruthy();
    expect(screen.getByLabelText('Naslovna fotografija: izabrana')).toBeTruthy(); // still selected
    expect(uploads).toHaveLength(1);

    await press('Sačuvaj farmu');
    await waitFor(() => expect(uploads).toHaveLength(2)); // the picture is sent again
    expect(await screen.findByText('Farma je sačuvana.')).toBeTruthy();
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(4);
  });

  it('refuses a picture that is not JPG, PNG or WebP', async () => {
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockResolvedValue(picked({ mimeType: 'image/gif' }) as never);
    const { client, uploads } = sellerClient({ 'farms.select': { data: farmRow(true) } });
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText('Odobrena');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Iz galerije' })[0]);
    expect(await screen.findByText('Dozvoljene su samo JPG, PNG i WebP slike.')).toBeTruthy();
    expect(uploads).toHaveLength(0);
  });

  it('explains a refused camera permission', async () => {
    jest.mocked(ImagePicker.requestCameraPermissionsAsync).mockResolvedValueOnce({
      granted: false,
    } as never);
    const { client } = sellerClient({ 'farms.select': { data: farmRow(true) } });
    await renderSeller(<MyFarmScreen />, client);
    await screen.findByText('Odobrena');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Slikaj kamerom' })[0]);
    expect(await screen.findByText(/Dozvoli kameru/)).toBeTruthy();
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it('shows an error with retry when the farm cannot be loaded', async () => {
    const { client } = sellerClient({ 'farms.select': { error: { message: 'down' } } });
    await renderSeller(<MyFarmScreen />, client);
    expect(await screen.findByText(/Ne mogu da učitam tvoju farmu/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pokušaj ponovo' })).toBeTruthy();
  });
});

describe('Moji proizvodi', () => {
  const withProducts = (
    approved = true,
    rows = [productRow('p1', 'Livadski med'), productRow('p2', 'Kestenov med', false)],
  ) =>
    sellerClient({
      'farms.select': { data: farmRow(approved) },
      'products.select': { data: rows },
    });

  it('sends a seller without a farm to make the farm first', async () => {
    const { client } = sellerClient();
    await renderSeller(<MyProductsScreen />, client);
    expect(await screen.findByText('REDIRECT /seller/farm')).toBeTruthy();
  });

  it('lists the products with price, unit and the Ima / Nema switch', async () => {
    const { client } = withProducts();
    await renderSeller(<MyProductsScreen />, client);
    expect(await screen.findByLabelText('Proizvod Livadski med')).toBeTruthy();
    expect(screen.getByLabelText('Proizvod Kestenov med')).toBeTruthy();
    expect(screen.getAllByText(/9,50\s€/)).toHaveLength(2);
    expect(screen.getByLabelText('Ima: Livadski med').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Nema: Kestenov med').props.accessibilityState.selected).toBe(
      true,
    );
    expect(screen.queryByText('Čeka odobrenje')).toBeNull();
  });

  it('tells the owner while the farm waits for approval', async () => {
    const { client } = withProducts(false);
    await renderSeller(<MyProductsScreen />, client);
    expect(await screen.findByLabelText('Farma čeka odobrenje')).toBeTruthy();
    expect(screen.getByText('Čeka odobrenje')).toBeTruthy();
  });

  it('says so when there are no products yet', async () => {
    const { client } = withProducts(true, []);
    await renderSeller(<MyProductsScreen />, client);
    expect(await screen.findByText(/Još nemaš proizvoda/)).toBeTruthy();
  });

  it('switches a product to Nema with one column update (and only when it changes)', async () => {
    const { client, calls } = withProducts();
    await renderSeller(<MyProductsScreen />, client);
    await screen.findByLabelText('Proizvod Livadski med');
    await fireEvent.press(screen.getByLabelText('Ima: Livadski med')); // already Ima: nothing happens
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(0);
    await fireEvent.press(screen.getByLabelText('Nema: Livadski med'));
    await waitFor(() => expect(calls.filter((c) => c.op === 'update')).toHaveLength(1));
    expect(calls.find((c) => c.op === 'update')).toMatchObject({
      payload: { in_stock: false },
      filters: [['id', 'p1']],
    });
  });

  it('asks before deleting, then deletes the product and its picture', async () => {
    const { client, calls, removed } = withProducts();
    await renderSeller(<MyProductsScreen />, client);
    const card = await screen.findByLabelText('Proizvod Livadski med');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Obriši' })[0]);
    expect(calls.filter((c) => c.op === 'delete')).toHaveLength(0); // not yet
    expect(card).toBeTruthy();
    await press('Odustani');
    expect(calls.filter((c) => c.op === 'delete')).toHaveLength(0);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Obriši' })[0]);
    await press('Da, obriši');
    await waitFor(() => expect(calls.filter((c) => c.op === 'delete')).toHaveLength(1));
    expect(calls.find((c) => c.op === 'delete')!.filters).toEqual([['id', 'p1']]);
    expect(removed).toEqual([[`${FARM}/product-p1.jpg`]]);
  });

  describe('while one change is saving', () => {
    /** Two products; the first update is held open until `release()` is called. */
    const held = () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      let first = true;
      const made = sellerClient({
        'farms.select': { data: farmRow(true) },
        'products.select': {
          data: [productRow('p1', 'Livadski med'), productRow('p2', 'Kestenov med', false)],
        },
        'products.update': async () => {
          if (first) {
            first = false;
            await gate;
          }
          return {};
        },
      });
      return { ...made, release };
    };

    it('shows that saving is in progress, and a tap on another product is answered, not lost', async () => {
      const { client, calls, release } = held();
      await renderSeller(<MyProductsScreen />, client);
      await screen.findByLabelText('Proizvod Livadski med');
      await fireEvent.press(screen.getByLabelText('Nema: Livadski med')); // starts, held open
      expect(await screen.findByLabelText('Čuvanje u toku')).toBeTruthy();

      await fireEvent.press(screen.getByLabelText('Ima: Kestenov med')); // another product
      expect(await screen.findByText(/Čuvanje je u toku/)).toBeTruthy(); // told, not ignored
      expect(calls.filter((c) => c.op === 'update')).toHaveLength(1); // and nothing else was sent

      release();
      await waitFor(() => expect(screen.queryByLabelText('Čuvanje u toku')).toBeNull());
      // after it is done, the same tap works
      await fireEvent.press(screen.getByLabelText('Ima: Kestenov med'));
      await waitFor(() => expect(calls.filter((c) => c.op === 'update')).toHaveLength(2));
      expect(calls.filter((c) => c.op === 'update')[1]).toMatchObject({
        payload: { in_stock: true },
        filters: [['id', 'p2']],
      });
    });

    it('two taps in the same instant send one change (the lock does not wait for a re-render)', async () => {
      const { client, calls, release } = held();
      await renderSeller(<MyProductsScreen />, client);
      await screen.findByLabelText('Proizvod Livadski med');
      const a = tapOf(screen.getByLabelText('Nema: Livadski med'));
      const b = tapOf(screen.getByLabelText('Ima: Kestenov med'));
      await act(async () => {
        a();
        b();
      });
      expect(calls.filter((c) => c.op === 'update')).toHaveLength(1);
      expect(screen.getByText(/Čuvanje je u toku/)).toBeTruthy();
      release();
      await waitFor(() => expect(screen.queryByLabelText('Čuvanje u toku')).toBeNull());
    });

    it('keeps the delete confirmation open when the delete did not start', async () => {
      const { client, calls, release } = held();
      await renderSeller(<MyProductsScreen />, client);
      await screen.findByLabelText('Proizvod Livadski med');
      // open the confirmation on the second product, then start a change on the first
      await fireEvent.press(screen.getAllByRole('button', { name: 'Obriši' })[1]);
      await fireEvent.press(screen.getByLabelText('Nema: Livadski med')); // held open
      await screen.findByLabelText('Čuvanje u toku');

      await press('Da, obriši'); // cannot start now
      expect(await screen.findByText(/Čuvanje je u toku/)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Da, obriši' })).toBeTruthy(); // still asking
      expect(calls.filter((c) => c.op === 'delete')).toHaveLength(0);

      release();
      await waitFor(() => expect(screen.queryByLabelText('Čuvanje u toku')).toBeNull());
      await press('Da, obriši'); // now it starts, and only now the question closes
      await waitFor(() => expect(calls.filter((c) => c.op === 'delete')).toHaveLength(1));
      expect(calls.find((c) => c.op === 'delete')!.filters).toEqual([['id', 'p2']]);
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Da, obriši' })).toBeNull());
    });
  });

  it('shows the error when a change is refused', async () => {
    const { client } = sellerClient({
      'farms.select': { data: farmRow(true) },
      'products.select': { data: [productRow('p1', 'Livadski med')] },
      'products.update': { error: { message: 'no', code: '42501' } },
    });
    await renderSeller(<MyProductsScreen />, client);
    await screen.findByLabelText('Proizvod Livadski med');
    await fireEvent.press(screen.getByLabelText('Nema: Livadski med'));
    expect(await screen.findByText('Nemaš pravo da mijenjaš ovaj proizvod.')).toBeTruthy();
  });

  it('opens the editor and the add screen', async () => {
    const { client } = withProducts();
    await renderSeller(<MyProductsScreen />, client);
    await screen.findByLabelText('Proizvod Livadski med');
    await fireEvent.press(screen.getAllByRole('button', { name: 'Izmijeni' })[0]);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/seller/product', params: { id: 'p1' } });
    await press('+ Dodaj proizvod');
    expect(router.push).toHaveBeenCalledWith('/seller/product');
  });
});

describe('Dodaj proizvod', () => {
  const setup = (params: Record<string, string> = {}, extra = {}) => {
    jest.mocked(useLocalSearchParams).mockReturnValue(params);
    return sellerClient({
      'farms.select': { data: farmRow(true) },
      'products.select': { data: [productRow('p1', 'Livadski med')] },
      'products.insert': { data: productRow('p9', 'Novi med') },
      // like the real server: the row that comes back carries the picture link that was sent
      'products.update': (c: { payload?: unknown }) => ({
        data: {
          ...productRow('p1', 'Livadski med'),
          ...((c.payload as { photo_url?: string }).photo_url
            ? { photo_url: (c.payload as { photo_url: string }).photo_url }
            : {}),
        },
      }),
      ...extra,
    });
  };

  it('needs a photo, name, category, price and unit, and says which one is missing', async () => {
    const { client, calls } = setup();
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await press('Dodaj proizvod');
    expect(screen.getByText('Dodaj fotografiju proizvoda.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Iz galerije' }));
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    await press('Dodaj proizvod');
    expect(screen.getByText('Upiši naziv proizvoda.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Naziv'), 'Novi med');
    await press('Dodaj proizvod');
    expect(screen.getByText('Izaberi kategoriju.')).toBeTruthy();
    await press('Kategorija: Med');
    await press('Dodaj proizvod');
    expect(screen.getByText(/Upiši cijenu u eurima/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,999');
    await press('Dodaj proizvod');
    expect(screen.getByText(/Upiši cijenu u eurima/)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,50');
    await press('Dodaj proizvod');
    expect(screen.getByText(/Upiši jedinicu/)).toBeTruthy();
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(0);
  });

  it('uploads the shrunken picture without GPS data, then adds the product and goes back to the list', async () => {
    const { client, calls, uploads } = setup();
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await fireEvent.press(screen.getByRole('button', { name: 'Iz galerije' }));
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    await fireEvent.changeText(screen.getByLabelText('Naziv'), 'Novi med');
    await press('Kategorija: Med');
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,50');
    await press('Jedinica: tegla');
    await press('Dodaj proizvod');

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/seller/products'));
    expect(uploads).toHaveLength(1);
    expect(uploads[0].path).toMatch(new RegExp(`^${FARM}/product-`));
    expect(uploads[0].options).toMatchObject({ contentType: 'image/jpeg' });
    expect(asText(new Uint8Array(uploads[0].body))).not.toContain('Exif');
    expect(calls.find((c) => c.op === 'insert')!.payload).toEqual({
      farm_id: FARM,
      name: 'Novi med',
      category: 'honey',
      price_cents: 950,
      unit: 'tegla',
      photo_url: publicUrl(uploads[0].path),
    });
  });

  it('works with the camera too', async () => {
    const { client } = setup();
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await press('Slikaj kamerom');
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    expect(ImagePicker.launchCameraAsync).toHaveBeenCalled();
    expect(ImagePicker.launchImageLibraryAsync).not.toHaveBeenCalled();
  });

  it('ignores a cancelled picker', async () => {
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockResolvedValue({ canceled: true, assets: null } as never);
    const { client } = setup();
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await press('Iz galerije');
    await act(async () => {});
    expect(screen.getByLabelText('Fotografija proizvoda: nije izabrana')).toBeTruthy();
  });

  it('edits a product: fields are filled in, the old picture stays unless replaced', async () => {
    const { client, calls, uploads, removed } = setup({ id: 'p1' });
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByText('Izmijeni proizvod');
    expect(
      (screen.getByLabelText('Naziv') as unknown as { props: { value: string } }).props.value,
    ).toBe('Livadski med');
    expect(
      (screen.getByLabelText('Cijena (€)') as unknown as { props: { value: string } }).props.value,
    ).toBe('9,50');
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '10');
    await press('Sačuvaj izmjene');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/seller/products'));
    expect(calls.find((c) => c.op === 'update')!.payload).toMatchObject({ price_cents: 1000 });
    expect(calls.find((c) => c.op === 'update')!.payload).not.toHaveProperty('photo_url');
    expect(uploads).toHaveLength(0);
    expect(removed).toHaveLength(0);
  });

  it('replacing the picture deletes the old file from the bucket', async () => {
    const { client, uploads, removed } = setup({ id: 'p1' });
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByText('Izmijeni proizvod');
    await press('Iz galerije');
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    await press('Sačuvaj izmjene');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/seller/products'));
    expect(uploads).toHaveLength(1);
    expect(removed).toEqual([[`${FARM}/product-p1.jpg`]]);
  });

  it('shows what went wrong and stays on the form', async () => {
    const { client } = setup(
      {},
      { 'products.insert': { error: { message: 'down' }, status: 400 } },
    );
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await press('Iz galerije');
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    await fireEvent.changeText(screen.getByLabelText('Naziv'), 'Novi med');
    await press('Kategorija: Med');
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,50');
    await press('Jedinica: kg');
    await press('Dodaj proizvod');
    expect(await screen.findByText(/Proizvod nije sačuvan/)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('pressing save again after a lost answer reuses the picture and never adds a second product', async () => {
    let selects = 0;
    const { client, calls, uploads, removed } = setup(
      {},
      {
        'products.insert': { error: { message: 'Failed to fetch', code: '' }, status: 0 },
        'products.update': (c: { payload?: unknown }) => ({
          data: {
            ...productRow('p9', 'Novi med'),
            photo_url: (c.payload as { photo_url: string }).photo_url,
          },
        }),
        'products.select': (c: { single?: boolean; filters: [string, unknown][] }) => {
          if (!c.single) return { data: [productRow('p1', 'Livadski med')] }; // the list
          selects += 1; // look-ups by picture link
          if (selects === 1) return { error: { message: 'Failed to fetch' }, status: 0 };
          const url = c.filters.find(([k]) => k === 'photo_url')![1] as string;
          return { data: { ...productRow('p9', 'Novi med'), photo_url: url } }; // it had arrived
        },
      },
    );
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    await fireEvent.press(screen.getByRole('button', { name: 'Iz galerije' }));
    await screen.findByLabelText('Fotografija proizvoda: izabrana');
    await fireEvent.changeText(screen.getByLabelText('Naziv'), 'Novi med');
    await press('Kategorija: Med');
    await fireEvent.changeText(screen.getByLabelText('Cijena (€)'), '9,50');
    await press('Jedinica: tegla');

    await press('Dodaj proizvod');
    expect(await screen.findByText(/Ne znamo da li je proizvod sačuvan/)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();

    await press('Dodaj proizvod');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/seller/products'));
    expect(uploads).toHaveLength(1); // the picture was sent once
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(1); // and the product added once
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(1); // the repeat edited that row
    expect(removed).toEqual([]);
  });

  it('two quick taps open the gallery once, and a later tap works again', async () => {
    let release!: (v: unknown) => void;
    jest
      .mocked(ImagePicker.launchImageLibraryAsync)
      .mockReturnValueOnce(new Promise((r) => (release = r)) as never);
    const { client } = setup();
    await renderSeller(<ProductFormScreen />, client);
    await screen.findByLabelText('Naziv');
    // Two taps in the same instant: both handlers run before React has re-rendered a "busy" state.
    const tap = tapOf(screen.getByRole('button', { name: 'Iz galerije' }));
    await act(async () => {
      tap();
      tap();
    });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Obrađujem…' })).toBeTruthy(); // the screen shows it is busy

    release({ canceled: true, assets: null });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Slikaj kamerom' })).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Iz galerije' }));
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
  });

  it('an unknown product id shows a message', async () => {
    const { client } = setup({ id: 'nope' });
    await renderSeller(<ProductFormScreen />, client);
    expect(await screen.findByText('Ovaj proizvod ne postoji.')).toBeTruthy();
  });

  it('a seller without a farm is sent to make one', async () => {
    const { client } = sellerClient();
    await renderSeller(<ProductFormScreen />, client);
    expect(await screen.findByText('REDIRECT /seller/farm')).toBeTruthy();
  });
});
