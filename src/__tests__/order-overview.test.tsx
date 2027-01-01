import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { View } from 'react-native';

import AccountScreen from '@/app/(tabs)/account';
import CartScreen from '@/app/(tabs)/cart';
import HomeScreen from '@/app/(tabs)/index';
import OrdersScreen from '@/app/orders';
import { groupOrders } from '@/data/order-groups';
import type { OrderRow } from '@/data/orders';
import type { Order, OrderStatus } from '@/data/types';
import { buyer, fakeClient, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    Redirect: ({ href }: { href: string }) => <Text>{`REDIRECT ${href}`}</Text>,
    router: {
      push: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: () => true,
    },
    useFocusEffect: (effect: () => void | (() => void)) =>
      jest.requireActual('@/test-focus').useFocusEffect(effect),
  };
});

// Thursday 10 Dec 2026, 10:00
beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 11, 10, 10) });
  jest.clearAllMocks();
  return AsyncStorage.clear();
});
afterEach(() => jest.useRealTimers());

const row = (id: string, status: OrderStatus, createdAt: string): OrderRow => ({
  id,
  farm_id: 'f1',
  pickup_date: '2026-12-11',
  status,
  total_cents: 950,
  created_at: createdAt,
  request_id: id,
  buyer_note: null,
  seller_note: null,
  order_items: [
    { id: `i-${id}`, product_id: 'p1', name: id, unit: 'kg', price_cents: 950, qty: 1 },
  ],
});

/** An `orders` table that keeps what is written to it, so a second app start reads the same rows. */
function ordersTable(rows: OrderRow[]) {
  const h = fakeClient();
  h.from.mockImplementation((() => {
    let patch: Partial<OrderRow> | null = null;
    const filters: [string, unknown][] = [];
    const matching = () =>
      rows.filter((r) => filters.every(([k, v]) => r[k as keyof OrderRow] === v));
    const q = {
      select: () => q,
      order: () => q,
      update: (p: Partial<OrderRow>) => ((patch = p), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      returns: async () => {
        const hit = matching();
        if (patch) hit.forEach((r) => Object.assign(r, patch));
        return { data: hit.map((r) => ({ ...r })), error: null };
      },
      maybeSingle: async () => ({ data: null, error: null }),
    };
    return q;
  }) as never);
  return h;
}

const banner = (n: number) => screen.queryByRole('button', { name: `Čeka potvrdu farme: ${n}` });
const anyBanner = () => screen.queryByRole('button', { name: /^Čeka potvrdu farme: / });
const tick = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

const mixed = () => [
  row('stara-na-cekanju', 'pending', '2026-12-01T09:00:00Z'),
  row('potvrdjena', 'confirmed', '2026-12-02T09:00:00Z'),
  row('preuzeta', 'picked_up', '2026-12-03T09:00:00Z'),
  row('spremna', 'ready', '2026-12-04T09:00:00Z'),
  row('otkazana', 'cancelled', '2026-12-05T09:00:00Z'),
  row('nova-na-cekanju', 'pending', '2026-12-06T09:00:00Z'),
];

describe('groupOrders', () => {
  const o = (id: string, status: OrderStatus, createdAt: string) =>
    ({ id, status, createdAt }) as Order;

  it('puts every status into its group, newest first', () => {
    const groups = groupOrders([
      o('a', 'pending', '2026-12-01T09:00:00Z'),
      o('b', 'ready', '2026-12-02T09:00:00Z'),
      o('c', 'cancelled', '2026-12-03T09:00:00+00:00'),
      o('d', 'confirmed', '2026-12-04T09:00:00Z'),
      o('e', 'picked_up', '2026-12-03T09:00:00.500+00:00'),
      o('f', 'pending', '2026-12-05T09:00:00Z'),
    ]);
    expect(groups.map((g) => [g.title, g.orders.map((x) => x.id)])).toEqual([
      ['Na čekanju', ['f', 'a']],
      ['U toku', ['d', 'b']],
      ['Završene', ['e', 'c']],
    ]);
  });

  it('leaves out empty groups', () => {
    expect(groupOrders([o('a', 'ready', '2026-12-01T09:00:00Z')]).map((g) => g.title)).toEqual([
      'U toku',
    ]);
    expect(groupOrders([])).toEqual([]);
  });
});

describe('Moje narudžbe: groups', () => {
  it('shows each group with its number, newest first', async () => {
    const { client } = ordersTable(mixed());
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    expect(screen.getByText('Na čekanju (2)')).toBeTruthy();
    expect(screen.getByText('U toku (2)')).toBeTruthy();
    expect(screen.getByText('Završene (2)')).toBeTruthy();
    const names = screen.getAllByText(/^1 × /).map((n) => [n.props.children].flat().join(''));
    expect(names).toEqual([
      '1 × nova-na-cekanju',
      '1 × stara-na-cekanju',
      '1 × spremna',
      '1 × potvrdjena',
      '1 × otkazana',
      '1 × preuzeta',
    ]);
  });

  it('does not show an empty group', async () => {
    const { client } = ordersTable([row('x', 'ready', '2026-12-01T09:00:00Z')]);
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    expect(screen.getByText('U toku (1)')).toBeTruthy();
    expect(screen.queryByText(/^Na čekanju/)).toBeNull();
    expect(screen.queryByText(/^Završene/)).toBeNull();
  });
});

describe.each([
  ['Početna', HomeScreen],
  ['Nalog', AccountScreen],
])('%s: the pending banner', (_name, Screen) => {
  it('tells a buyer how many orders wait and opens Moje narudžbe', async () => {
    const { client } = ordersTable(mixed());
    await renderApp(<Screen />, undefined, { client, ...buyer });
    await fireEvent.press(banner(2)!);
    expect(router.push).toHaveBeenCalledWith('/orders');
  });

  it('is not there without pending orders', async () => {
    const { client } = ordersTable([row('x', 'confirmed', '2026-12-01T09:00:00Z')]);
    await renderApp(<Screen />, undefined, { client, ...buyer });
    expect(anyBanner()).toBeNull();
  });

  it('is not there for a seller, whose list holds the orders of their farm', async () => {
    const { client } = ordersTable(mixed());
    await renderApp(<Screen />, undefined, { client, ...seller });
    expect(anyBanner()).toBeNull();
  });

  it('is not there for a signed-out visitor', async () => {
    const { client } = ordersTable(mixed());
    await renderApp(<Screen />, undefined, { client });
    expect(anyBanner()).toBeNull();
  });

  it('is not there while the role is not known yet', async () => {
    const { client } = ordersTable(mixed());
    await renderApp(<Screen />, undefined, { client, user: buyer.user });
    expect(anyBanner()).toBeNull();
  });

  it('follows the farm: the number drops after the 30 s refresh', async () => {
    const rows = mixed();
    const { client } = ordersTable(rows);
    await renderApp(<Screen />, undefined, { client, ...buyer });
    expect(banner(2)).toBeTruthy();
    rows[0].status = 'confirmed'; // the farm answers
    await tick(30_000);
    expect(banner(1)).toBeTruthy();
    rows[5].status = 'cancelled';
    await tick(30_000);
    expect(anyBanner()).toBeNull();
  });
});

it('the number changes right after the buyer cancels', async () => {
  const { client } = ordersTable(mixed());
  await renderApp(
    <>
      <HomeScreen />
      <OrdersScreen />
    </>,
    undefined,
    { client, ...buyer },
  );
  expect(banner(2)).toBeTruthy();
  await fireEvent.press(screen.getAllByRole('button', { name: 'Otkaži narudžbu' })[0]);
  await fireEvent.press(screen.getByRole('button', { name: 'Da, otkaži' }));
  expect(banner(1)).toBeTruthy();
  expect(screen.getByText('Na čekanju (1)')).toBeTruthy();
  expect(screen.getByText('Završene (3)')).toBeTruthy();
});

it('three separate orders from three farms are all there, also after the app starts again', async () => {
  const rows: OrderRow[] = [];
  const h = ordersTable(rows);
  // what place_orders does in the database: one more order, the earlier ones stay
  h.rpc.mockImplementation((async (
    _fn: string,
    args: { p_lines: { product_id: string }[]; p_request_id: string },
  ) => {
    const n = rows.length + 1;
    rows.push({
      ...row(`o${n}`, 'pending', `2026-12-10T10:0${n}:00Z`),
      farm_id: `f${args.p_lines[0].product_id.slice(1)}`, // p1..p3 are at f1..f3
      request_id: args.p_request_id,
    });
    return { data: [], error: null };
  }) as never);

  const checkouts = [
    ['p1', 'Pčelinjak Brdo: pet 11.12.'],
    ['p2', 'Zelena dolina: sub 12.12.'],
    ['p3', 'Stari voćnjak: sub 12.12.'],
  ];
  for (const [productId, day] of checkouts) {
    const view = await renderApp(<CartScreen />, [{ productId, qty: 1 }], {
      client: h.client,
      ...buyer,
    });
    await fireEvent.press(screen.getByLabelText(day));
    await fireEvent.press(screen.getByRole('button', { name: 'Naruči' }));
    await view.unmount();
  }
  expect(h.rpc).toHaveBeenCalledTimes(3);
  expect(new Set(rows.map((r) => r.request_id)).size).toBe(3);

  // twice: the first start and a reload
  for (let start = 0; start < 2; start++) {
    const view = await renderApp(
      <View>
        <OrdersScreen />
      </View>,
      undefined,
      { client: h.client, ...buyer },
    );
    expect(screen.getByText('Na čekanju (3)')).toBeTruthy();
    for (const farm of ['Pčelinjak Brdo', 'Zelena dolina', 'Stari voćnjak']) {
      const card = screen.getByLabelText(`Narudžba ${farm}`);
      expect(within(card).getByText('Čeka potvrdu farme')).toBeTruthy();
    }
    await view.unmount();
  }
});
