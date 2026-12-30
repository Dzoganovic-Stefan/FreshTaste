import { fakeClient } from '@/test-supabase';

import {
  fetchMyOrders,
  mapOrder,
  orderErrorMessage,
  placeOrdersRemote,
  type OrderRow,
} from './orders';

const row: OrderRow = {
  id: 'o1',
  farm_id: 'f1',
  pickup_date: '2026-12-14',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-12T09:00:00Z',
  request_id: null,
  order_items: [
    {
      id: 'i1',
      product_id: 'p1',
      name: 'Livadski med',
      unit: 'tegla 450 g',
      price_cents: 950,
      qty: 2,
    },
    { id: 'i2', product_id: null, name: 'Obrisan proizvod', unit: 'kg', price_cents: 100, qty: 1 },
  ],
};

it('maps an order row with its items (deleted products keep their copy)', () => {
  expect(mapOrder(row)).toEqual({
    id: 'o1',
    farmId: 'f1',
    pickupDate: '2026-12-14',
    status: 'pending',
    totalCents: 1900,
    createdAt: '2026-12-12T09:00:00Z',
    requestId: null,
    buyerNote: null,
    sellerNote: null,
    lines: [
      { productId: 'p1', name: 'Livadski med', unit: 'tegla 450 g', qty: 2, priceCents: 950 },
      { productId: 'i2', name: 'Obrisan proizvod', unit: 'kg', qty: 1, priceCents: 100 },
    ],
  });
});

it('fetches my orders', async () => {
  const { client } = fakeClient({ orders: { data: [row], error: null } });
  expect((await fetchMyOrders(client))[0].totalCents).toBe(1900);
});

it('throws when orders cannot be fetched', async () => {
  const { client } = fakeClient({ orders: { data: null, error: { message: 'Failed to fetch' } } });
  await expect(fetchMyOrders(client)).rejects.toThrow('Failed to fetch');
});

it('sends only ids and quantities to place_orders (never prices or totals)', async () => {
  const { client, rpc } = fakeClient();
  await placeOrdersRemote(
    client,
    [
      { productId: 'a', qty: 2 },
      { productId: 'b', qty: 1 },
    ],
    { f1: '2026-12-14', f2: undefined },
  );
  expect(rpc).toHaveBeenCalledWith('place_orders', {
    p_lines: [
      { product_id: 'a', qty: 2 },
      { product_id: 'b', qty: 1 },
    ],
    p_pickup_dates: { f1: '2026-12-14' },
  });
});

it.each([
  ['product unavailable', undefined, 'više nije dostupan'],
  ['pickup date not available for farm X', undefined, 'termin'],
  ['not authenticated', '28000', 'Prijavi se ponovo'],
  ['connection reset', undefined, 'Narudžba nije poslata'],
])('maps order error "%s"', (message, code, part) => {
  expect(orderErrorMessage({ message, code })).toContain(part);
});

it('rejects with the Serbian message when place_orders fails', async () => {
  const { client } = fakeClient({ rpc: { data: null, error: { message: 'product unavailable' } } });
  await expect(placeOrdersRemote(client, [{ productId: 'a', qty: 1 }], {})).rejects.toThrow(
    'više nije dostupan',
  );
});

it('sends the request key so a repeated send returns the first orders', async () => {
  const { client, rpc } = fakeClient();
  await placeOrdersRemote(client, [{ productId: 'a', qty: 1 }], { f1: '2026-12-14' }, 'req-1');
  expect(rpc).toHaveBeenCalledWith(
    'place_orders',
    expect.objectContaining({ p_request_id: 'req-1' }),
  );
});

it('maps the seller refusal to a clear message', () => {
  expect(orderErrorMessage({ message: 'sellers cannot place orders', code: '42501' })).toMatch(
    /Prodavački nalog/,
  );
});
