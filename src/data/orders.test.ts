import { fakeClient } from '@/test-supabase';
import { lost, refused, sellerClient, serverError } from '@/test-seller';

import {
  cancelErrorMessage,
  cancelOrder,
  FARM_ORDER_COLUMNS,
  fetchMyOrders,
  mapFarmOrder,
  mapOrder,
  ORDER_COLUMNS,
  orderErrorMessage,
  placeOrdersRemote,
  type FarmOrderRow,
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

describe('messages (p_notes)', () => {
  const cart = [{ productId: 'a', qty: 1 }];

  it('sends one message per farm as p_notes, and still no prices', async () => {
    const { client, rpc } = fakeClient();
    await placeOrdersRemote(client, cart, { f1: '2026-12-14' }, 'req-1', {
      f1: 'Dolazimo između 10 i 13',
    });
    expect(rpc).toHaveBeenCalledWith('place_orders', {
      p_lines: [{ product_id: 'a', qty: 1 }],
      p_pickup_dates: { f1: '2026-12-14' },
      p_request_id: 'req-1',
      p_notes: { f1: 'Dolazimo između 10 i 13' },
    });
  });

  it.each([[undefined], [{}]])(
    'leaves p_notes out when there is no message (%j)',
    async (notes) => {
      const { client, rpc } = fakeClient();
      await placeOrdersRemote(client, cart, { f1: '2026-12-14' }, 'req-1', notes);
      const args = (rpc.mock.calls as unknown as [string, object][])[0][1];
      expect(Object.keys(args)).not.toContain('p_notes');
    },
  );

  it('maps the order columns of both readers, with the messages', () => {
    expect(ORDER_COLUMNS).toContain('buyer_note');
    expect(ORDER_COLUMNS).toContain('seller_note');
    expect(ORDER_COLUMNS).not.toContain('buyer_email'); // the buyer does not need his own email back
    expect(FARM_ORDER_COLUMNS).toContain('buyer_email');
    expect(FARM_ORDER_COLUMNS).toContain('buyer_name');
  });

  it('maps messages and the buyer of an order the farm reads', () => {
    const farmRow: FarmOrderRow = {
      ...row,
      buyer_note: 'Dolazimo u 11',
      seller_note: 'Čeka vas na kapiji',
      buyer_name: 'Mila Kupac',
      buyer_email: 'mila@primjer.me',
    };
    expect(mapFarmOrder(farmRow)).toMatchObject({
      buyerNote: 'Dolazimo u 11',
      sellerNote: 'Čeka vas na kapiji',
      buyerName: 'Mila Kupac',
      buyerEmail: 'mila@primjer.me',
    });
    expect(mapFarmOrder({ ...farmRow, buyer_email: undefined as never }).buyerEmail).toBeNull();
  });

  it.each([
    ['note too long (at most 300 characters)', 'najviše 300'],
    ['invalid notes', 'najviše 300'],
    ['violates check constraint "orders_buyer_note_len"', 'Narudžba nije poslata'],
  ])('maps note error "%s"', (message, part) => {
    expect(orderErrorMessage({ message })).toContain(part);
  });
});

describe('cancelOrder (the buyer cancels)', () => {
  it('writes only status = cancelled, only for that order and only while it is still pending', async () => {
    const saved: OrderRow = { ...row, status: 'cancelled' };
    const { client, calls } = sellerClient({ 'orders.update': { data: [saved] } });
    const res = await cancelOrder(client, 'o1');
    expect(res).toMatchObject({ id: 'o1', status: 'cancelled' });
    expect(calls).toHaveLength(1);
    expect(calls[0].payload).toEqual({ status: 'cancelled' }); // no seller_note, nothing else
    expect(calls[0].filters).toEqual([
      ['id', 'o1'],
      ['status', 'pending'], // "if the farm did not answer meanwhile"
    ]);
  });

  it("says 'stale' when no row matched (the farm answered): nothing else is written", async () => {
    const { client, calls } = sellerClient({ 'orders.update': { data: [] } });
    expect(await cancelOrder(client, 'o1')).toBe('stale');
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(1);
    expect(calls.filter((c) => c.op === 'select')).toHaveLength(0);
  });

  it('a refusal becomes a message and the order is not read again', async () => {
    const { client, calls } = sellerClient({ 'orders.update': refused('42501', 403) });
    await expect(cancelOrder(client, 'o1')).rejects.toThrow('Prijava je istekla');
    expect(calls.filter((c) => c.op === 'select')).toHaveLength(0);
  });

  it('the trigger saying the status path is closed means the order moved on: stale', async () => {
    const { client } = sellerClient({
      'orders.update': {
        error: { message: 'invalid order status change: confirmed -> cancelled', code: '23514' },
        status: 400,
      },
    });
    expect(await cancelOrder(client, 'o1')).toBe('stale');
  });

  describe('when the answer is lost, the order is read again before anything is said', () => {
    it.each([
      ['the connection dropped', lost],
      ['the server answered 503', serverError(503)],
    ])('%s and the order is cancelled: it counts as done', async (_n, answer) => {
      const { client, calls } = sellerClient({
        'orders.update': answer,
        'orders.select': { data: { ...row, status: 'cancelled' } },
      });
      expect(await cancelOrder(client, 'o1')).toMatchObject({ status: 'cancelled' });
      expect(calls.filter((c) => c.op === 'update')).toHaveLength(1); // never sent twice
      expect(calls.find((c) => c.op === 'select')!.filters).toEqual([['id', 'o1']]);
    });

    it('the order is in another status (the farm answered): stale', async () => {
      const { client } = sellerClient({
        'orders.update': lost,
        'orders.select': { data: { ...row, status: 'confirmed' } },
      });
      expect(await cancelOrder(client, 'o1')).toBe('stale');
    });

    it('the order is still pending: told that it was not saved', async () => {
      const { client } = sellerClient({ 'orders.update': lost, 'orders.select': { data: row } });
      await expect(cancelOrder(client, 'o1')).rejects.toThrow('Otkazivanje nije sačuvano');
    });

    it.each([
      ['the read fails too', lost],
      ['the row cannot be seen', { data: null }],
    ])('%s: told that it is unknown, nothing is claimed', async (_n, answer) => {
      const { client } = sellerClient({ 'orders.update': lost, 'orders.select': answer });
      await expect(cancelOrder(client, 'o1')).rejects.toThrow('Ne znamo da li je otkazivanje');
    });
  });

  it('an update that throws is treated like a lost answer', async () => {
    const { client } = sellerClient({
      'orders.update': () => {
        throw new Error('boom');
      },
      'orders.select': { data: { ...row, status: 'cancelled' } },
    });
    expect(await cancelOrder(client, 'o1')).toMatchObject({ status: 'cancelled' });
  });

  it('cancelErrorMessage', () => {
    expect(cancelErrorMessage({ message: 'x', code: '42501' })).toContain('Prijava je istekla');
    expect(cancelErrorMessage({ message: 'timeout' })).toContain('Otkazivanje nije sačuvano');
  });
});
