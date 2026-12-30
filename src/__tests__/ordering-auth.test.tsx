import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import CartScreen from '@/app/(tabs)/cart';
import OrdersScreen from '@/app/orders';
import { sampleCatalog } from '@/data/catalog';
import type { OrderRow } from '@/data/orders';
import { parseStoredCart } from '@/state/store';
import { buyer, fakeClient, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('@/test-focus').useFocusEffect(effect),
}));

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
  return AsyncStorage.clear();
});

const twoFarms = [
  { productId: 'p1', qty: 2 }, // Livadski med 9,50 · Pčelinjak Brdo (Mon–Sat)
  { productId: 'p2', qty: 1 }, // Paradajz 4,50 · Zelena dolina (Tue, Thu, Sat)
];

const pickDates = async () => {
  await fireEvent.press(screen.getByLabelText('Pčelinjak Brdo: pet 11.12.'));
  await fireEvent.press(screen.getByLabelText('Zelena dolina: sub 12.12.'));
};

describe('cart with Supabase on', () => {
  it('asks a signed-out visitor to log in, and keeps the cart', async () => {
    const { client, rpc } = fakeClient();
    await renderApp(<CartScreen />, twoFarms, { client });
    expect(screen.getByText('Korpa ostaje sačuvana dok se prijavljuješ.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Prijavi se da naručiš' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/login', params: { next: '/cart' } });
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText('Pčelinjak Brdo')).toBeTruthy();
  });

  it('a signed-in buyer sends the cart to place_orders and then reads orders from the database', async () => {
    const { client, rpc, from } = fakeClient();
    await renderApp(
      <>
        <CartScreen />
        <OrdersScreen />
      </>,
      twoFarms,
      { client, ...buyer },
    );
    await pickDates();
    await fireEvent.press(screen.getByRole('button', { name: 'Naruči' }));
    expect(rpc).toHaveBeenCalledWith('place_orders', {
      p_lines: [
        { product_id: 'p1', qty: 2 },
        { product_id: 'p2', qty: 1 },
      ],
      p_pickup_dates: { f1: '2026-12-11', f2: '2026-12-12' },
      p_request_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(router.push).toHaveBeenCalledWith('/orders');
    expect(screen.getByText('Korpa je prazna')).toBeTruthy();
    expect(from).toHaveBeenCalledWith('orders'); // "Moje narudžbe" re-read from the database
  });

  it('keeps the cart and explains when the database rejects the order', async () => {
    const { client } = fakeClient({
      rpc: { data: null, error: { message: 'product unavailable' } },
    });
    await renderApp(<CartScreen />, twoFarms, { client, ...buyer });
    await pickDates();
    await fireEvent.press(screen.getByRole('button', { name: 'Naruči' }));
    expect(await screen.findByText(/više nije dostupan/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByText('Pčelinjak Brdo')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Naruči' }).props.accessibilityState.disabled).toBe(
      false,
    );
  });

  it('sellers cannot order', async () => {
    const { client, rpc } = fakeClient();
    await renderApp(<CartScreen />, twoFarms, { client, ...seller });
    await pickDates();
    const cta = screen.getByRole('button', { name: 'Prodavci ne mogu naručivati' });
    expect(cta.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(cta);
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText(/Tvoj nalog je prodavački/)).toBeTruthy();
  });
});

describe('Moje narudžbe', () => {
  const row: OrderRow = {
    id: 'o1',
    farm_id: 'f1',
    pickup_date: '2026-12-11',
    status: 'confirmed',
    total_cents: 1900,
    created_at: '2026-12-10T09:00:00Z',
    request_id: null,
    order_items: [
      { id: 'i1', product_id: 'p1', name: 'Livadski med', unit: 'tegla', price_cents: 950, qty: 2 },
    ],
  };

  it('reads the signed-in buyer’s orders from the database', async () => {
    const { client } = fakeClient({ orders: { data: [row], error: null } });
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    const card = within(await screen.findByLabelText('Narudžba Pčelinjak Brdo'));
    expect(card.getByText('Potvrđeno')).toBeTruthy();
    expect(card.getByText(/Ukupno 19,00\s€/)).toBeTruthy();
    expect(card.getByText(/Preuzimanje pet 11\.12\./)).toBeTruthy();
  });

  it('shows an error with retry when the database cannot be reached', async () => {
    const { client, from } = fakeClient({
      orders: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    expect(await screen.findByText(/Ne mogu da učitam narudžbe/)).toBeTruthy();
    const before = from.mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Pokušaj ponovo' }));
    await act(async () => {});
    expect(from.mock.calls.length).toBeGreaterThan(before);
  });

  it('asks a signed-out visitor to log in', async () => {
    await renderApp(<OrdersScreen />, undefined, { client: fakeClient().client });
    await fireEvent.press(screen.getByRole('button', { name: 'Prijavi se' }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/login', params: { next: '/orders' } });
  });
});

describe('cart persistence', () => {
  it('parseStoredCart keeps only valid lines of products that still exist', () => {
    const raw = JSON.stringify([
      { productId: 'p1', qty: 2 },
      { productId: 'gone', qty: 1 },
      { productId: 'p2', qty: 0 },
      { productId: 'p2', qty: 100 },
      { productId: 'p3', qty: 1.5 },
      null,
    ]);
    expect(parseStoredCart(raw, sampleCatalog)).toEqual([{ productId: 'p1', qty: 2 }]);
    expect(parseStoredCart('not json', sampleCatalog)).toEqual([]);
    expect(parseStoredCart(null, sampleCatalog)).toEqual([]);
  });

  it('restores the cart after a restart (the magic link may reopen the app)', async () => {
    await AsyncStorage.setItem('freshtaste.cart.v1', JSON.stringify([{ productId: 'p2', qty: 3 }]));
    await renderApp(<CartScreen />, undefined, { persistCart: true });
    expect(await screen.findByText('Zelena dolina')).toBeTruthy();
    expect(screen.getByLabelText('Količina: 3')).toBeTruthy();
  });

  it('saves every cart change', async () => {
    await AsyncStorage.setItem('freshtaste.cart.v1', JSON.stringify([{ productId: 'p2', qty: 1 }]));
    await renderApp(<CartScreen />, undefined, { persistCart: true });
    await screen.findByLabelText('Količina: 1');
    await fireEvent.press(screen.getByLabelText('Više: Paradajz'));
    await act(async () => {});
    expect(JSON.parse((await AsyncStorage.getItem('freshtaste.cart.v1')) ?? '[]')).toEqual([
      { productId: 'p2', qty: 2 },
    ]);
  });
});
