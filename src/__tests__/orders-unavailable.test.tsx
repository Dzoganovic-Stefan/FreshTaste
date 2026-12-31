import { screen, within } from '@testing-library/react-native';

import OrdersScreen from '@/app/orders';
import type { OrderRow } from '@/data/orders';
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
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('@/test-focus').useFocusEffect(effect),
}));

const row = (farm: string): OrderRow => ({
  id: `o-${farm}`,
  farm_id: farm,
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-10T09:00:00Z',
  request_id: null,
  order_items: [
    { id: 'i1', product_id: 'p1', name: 'Livadski med', unit: 'tegla', price_cents: 950, qty: 2 },
  ],
});

it('shows an order whose farm is not in the catalog, instead of hiding it', async () => {
  // 'f1' is Pčelinjak Brdo in the sample catalog; 'hidden-farm' is not approved / not visible to buyers
  const { client } = fakeClient({ orders: { data: [row('f1'), row('hidden-farm')], error: null } });
  await renderApp(<OrdersScreen />, undefined, { client, ...buyer });

  const normal = within(await screen.findByLabelText('Narudžba Pčelinjak Brdo'));
  expect(normal.getByText(/Preuzimanje pet 11\.12\. · /)).toBeTruthy();

  const hidden = within(screen.getByLabelText('Narudžba Farma trenutno nije dostupna'));
  expect(hidden.getByText('Farma trenutno nije dostupna')).toBeTruthy();
  expect(hidden.getByText('Čeka potvrdu farme')).toBeTruthy();
  expect(hidden.getByText(/2 × Livadski med/)).toBeTruthy();
  expect(hidden.getByText(/Ukupno 19,00\s€/)).toBeTruthy();
  expect(hidden.getByText('Preuzimanje pet 11.12.')).toBeTruthy(); // no address of a farm we cannot show
});

it('still says "no orders" when there are none', async () => {
  const { client } = fakeClient({ orders: { data: [], error: null } });
  await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
  expect(await screen.findByText('Još nemaš narudžbi.')).toBeTruthy();
});
