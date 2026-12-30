import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import CartScreen from '@/app/(tabs)/cart';
import { ORDER_COLUMNS, type OrderRow } from '@/data/orders';
import { buyer, fakeClient } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  },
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

const cart = [
  { productId: 'p1', qty: 2 },
  { productId: 'p2', qty: 1 },
];
const dates = async (honey = 'pet 11.12.', veg = 'sub 12.12.') => {
  await fireEvent.press(screen.getByLabelText(`Pčelinjak Brdo: ${honey}`));
  await fireEvent.press(screen.getByLabelText(`Zelena dolina: ${veg}`));
};
const order = () => fireEvent.press(screen.getByRole('button', { name: 'Naruči' }));
const argsOf = (rpc: jest.Mock, n: number) =>
  (rpc.mock.calls[n] as unknown as [string, { p_request_id: string; p_lines: unknown[] }])[1];
const keyOf = (rpc: jest.Mock, n: number) => argsOf(rpc, n).p_request_id;

const orderRow = (requestId: string): OrderRow => ({
  id: 'o1',
  farm_id: 'f1',
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-10T09:00:00Z',
  request_id: requestId,
  order_items: [],
});

/** rpc fails (the answer was lost); `orders` then returns what the database holds. */
function lostAnswer(held: (key: string) => OrderRow[]) {
  const f = fakeClient({ rpc: { data: null, error: { message: 'Failed to fetch' } } });
  f.from.mockImplementation((table: string) => {
    const q = {
      select: (cols?: string) => (void cols, q),
      order: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: null, error: null }),
      returns: async () => ({
        data: table === 'orders' && f.rpc.mock.calls.length ? held(keyOf(f.rpc, 0)) : [],
        error: null,
      }),
    };
    return q;
  });
  return f;
}

describe('the request key of a checkout', () => {
  it('stays the same when the buyer repeats the same cart and dates', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    await order();
    await act(async () => {});
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(keyOf(rpc, 0)).toMatch(/^[0-9a-f-]{36}$/);
    expect(keyOf(rpc, 1)).toBe(keyOf(rpc, 0));
  });

  it('changes when a quantity changes', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    await fireEvent.press(screen.getByLabelText('Više: Paradajz'));
    await order();
    await act(async () => {});
    expect(keyOf(rpc, 1)).not.toBe(keyOf(rpc, 0));
  });

  it('changes when a product is removed', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    await fireEvent.press(screen.getByLabelText('Manje: Paradajz'));
    await order();
    await act(async () => {});
    expect(argsOf(rpc, 1).p_lines).toHaveLength(1);
    expect(keyOf(rpc, 1)).not.toBe(keyOf(rpc, 0));
  });

  it('changes when a pickup date changes', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    await fireEvent.press(screen.getByLabelText('Zelena dolina: uto 15.12.'));
    await order();
    await act(async () => {});
    expect(keyOf(rpc, 1)).not.toBe(keyOf(rpc, 0));
  });

  it('survives an app restart together with the cart', async () => {
    await AsyncStorage.setItem('freshtaste.cart.v1', JSON.stringify(cart));
    const a = fakeClient({ rpc: { data: null, error: { message: 'Failed to fetch' } } });
    const first = await renderApp(<CartScreen />, undefined, {
      client: a.client,
      ...buyer,
      persistCart: true,
    });
    await screen.findByText('Zelena dolina');
    await dates();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    const key = keyOf(a.rpc, 0);
    expect(await AsyncStorage.getItem('freshtaste.checkout.v1')).toContain(key);
    await first.unmount();

    const b = fakeClient({ rpc: { data: null, error: { message: 'Failed to fetch' } } });
    await renderApp(<CartScreen />, undefined, { client: b.client, ...buyer, persistCart: true });
    await screen.findByText('Zelena dolina');
    await dates();
    await order();
    await act(async () => {});
    expect(keyOf(b.rpc, 0)).toBe(key);
  });

  it('is forgotten after the orders went through', async () => {
    await AsyncStorage.setItem('freshtaste.cart.v1', JSON.stringify(cart));
    const { client } = fakeClient();
    await renderApp(<CartScreen />, undefined, { client, ...buyer, persistCart: true });
    await screen.findByText('Zelena dolina');
    await dates();
    await order();
    await act(async () => {});
    expect(router.push).toHaveBeenCalledWith('/orders');
    expect(await AsyncStorage.getItem('freshtaste.checkout.v1')).toBeNull();
  });
});

const KEY_STORE = 'freshtaste.checkout.v1';
const note = (farm: string) => screen.getByLabelText(`Poruka farmi: ${farm}`);
const notesOf = (rpc: jest.Mock, n: number) =>
  (rpc.mock.calls[n] as unknown as [string, { p_notes?: Record<string, string> }])[1].p_notes;

describe('the request key is on disk before the order is sent', () => {
  // AsyncStorage.setItem is already a jest.fn: change its behaviour and put the original back after
  // each test (mockRestore would wipe it).
  const setItem = jest.mocked(AsyncStorage.setItem);
  const original = setItem.getMockImplementation()!;
  afterEach(() => setItem.mockImplementation(original));

  const persisted = async (client: ReturnType<typeof fakeClient>['client']) => {
    await AsyncStorage.setItem('freshtaste.cart.v1', JSON.stringify(cart));
    await renderApp(<CartScreen />, undefined, { client, ...buyer, persistCart: true });
    await screen.findByText('Zelena dolina');
    await dates();
  };

  it('waits for the write to finish before sending', async () => {
    const events: string[] = [];
    const { client, rpc } = fakeClient();
    rpc.mockImplementation(async () => {
      events.push('sent');
      return { data: null, error: null };
    });
    await persisted(client);
    setItem.mockImplementation(async (k, v) => {
      if (k !== KEY_STORE) return original(k, v);
      await new Promise((r) => setTimeout(r, 40)); // a slow disk
      await original(k, v);
      events.push('key written');
    });
    await order();
    await act(async () => {});
    expect(events).toEqual(['key written', 'sent']);
  });

  it('a stored key is on disk at the moment the order goes out', async () => {
    let onDisk: string | null = null;
    const { client, rpc } = fakeClient();
    rpc.mockImplementation(async () => {
      onDisk = await AsyncStorage.getItem(KEY_STORE);
      return { data: null, error: null };
    });
    await persisted(client);
    await order();
    await act(async () => {});
    expect(onDisk).toContain(keyOf(rpc, 0));
  });

  it('a failed write does not stop the order, and the next press writes again', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await persisted(client);
    setItem.mockImplementation(async (k, v) => {
      if (k === KEY_STORE) throw new Error('disk full');
      return original(k, v);
    });
    setItem.mockClear();
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    expect(rpc).toHaveBeenCalledTimes(1); // sent although the key could not be saved
    await order();
    await act(async () => {});
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(keyOf(rpc, 1)).toBe(keyOf(rpc, 0));
    expect(setItem.mock.calls.filter(([k]) => k === KEY_STORE)).toHaveLength(2); // tried on every press
  });
});

describe('a message to the farm', () => {
  it('is sent as p_notes, trimmed, only for farms in the cart, and is cleared after the order', async () => {
    const { client, rpc } = fakeClient();
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await fireEvent.changeText(note('Pčelinjak Brdo'), '  Dolazimo između 10 i 13  ');
    await fireEvent.changeText(note('Zelena dolina'), '   ');
    await order();
    await act(async () => {});
    expect(Object.values(notesOf(rpc, 0)!)).toEqual(['Dolazimo između 10 i 13']);
  });

  it('is left out of the call when empty (the call stays as it was)', async () => {
    const { client, rpc } = fakeClient();
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await act(async () => {});
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(notesOf(rpc, 0)).toBeUndefined();
  });

  it('does not change the request key: same cart, another message, same key', async () => {
    const { client, rpc } = fakeClient({
      rpc: { data: null, error: { message: 'Failed to fetch' } },
    });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await fireEvent.changeText(note('Pčelinjak Brdo'), 'Prva poruka');
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    await fireEvent.changeText(note('Pčelinjak Brdo'), 'Druga poruka');
    await order();
    await act(async () => {});
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(keyOf(rpc, 1)).toBe(keyOf(rpc, 0));
    expect(Object.values(notesOf(rpc, 1)!)).toEqual(['Druga poruka']); // the new text is what is sent
  });

  it('stays in the field when the order fails, so the buyer does not type it again', async () => {
    const { client } = fakeClient({ rpc: { data: null, error: { message: 'Failed to fetch' } } });
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await fireEvent.changeText(note('Pčelinjak Brdo'), 'Stižemo oko 11');
    await order();
    await screen.findByText(/Narudžba nije poslata/);
    expect(note('Pčelinjak Brdo').props.value).toBe('Stižemo oko 11');
  });

  it('is limited to 300 characters in the field', async () => {
    const { client } = fakeClient();
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    expect(note('Pčelinjak Brdo').props.maxLength).toBe(300);
  });

  it('is announced above the order button', async () => {
    const { client } = fakeClient();
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    expect(screen.getByText('Farma vidi tvoje ime, email i poruku.')).toBeTruthy();
  });
});

describe('a lost answer', () => {
  it('reloads the orders first; if the first send did arrive, the cart is done', async () => {
    const { client, rpc, from } = lostAnswer((key) => [orderRow(key)]);
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    await act(async () => {});
    expect(rpc).toHaveBeenCalledTimes(1); // no second send
    expect(from).toHaveBeenCalledWith('orders');
    expect(screen.queryByText(/Narudžba nije poslata/)).toBeNull();
    expect(router.push).toHaveBeenCalledWith('/orders');
    expect(screen.getByText('Korpa je prazna')).toBeTruthy();
  });

  it('reloads the orders and keeps the cart when the first send did not arrive', async () => {
    const { client, rpc, from } = lostAnswer(() => []);
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    const before = from.mock.calls.filter((c) => c[0] === 'orders').length;
    await order();
    expect(await screen.findByText(/Narudžba nije poslata/)).toBeTruthy();
    expect(from.mock.calls.filter((c) => c[0] === 'orders').length).toBeGreaterThan(before);
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByText('Pčelinjak Brdo')).toBeTruthy();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('does not take another order for ours: only the same key counts', async () => {
    const { client } = lostAnswer(() => [orderRow('some-other-key')]);
    await renderApp(<CartScreen />, cart, { client, ...buyer });
    await dates();
    await order();
    expect(await screen.findByText(/Narudžba nije poslata/)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('asks for the request key column when it reads orders', () => {
    expect(ORDER_COLUMNS).toContain('request_id');
  });
});
