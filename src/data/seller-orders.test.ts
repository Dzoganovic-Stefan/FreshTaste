import { lost, refused, sellerClient, serverError } from '@/test-seller';

import type { FarmOrderRow } from './orders';
import {
  changeOrder,
  fetchFarmOrders,
  isFinished,
  NEXT_STATUS,
  orderChangeMessage,
  sortFarmOrders,
} from './seller-orders';
import { mapFarmOrder } from './orders';
import type { FarmOrder, OrderStatus } from './types';

const FARM = '11111111-1111-4111-8111-111111111111';

const row = (over: Partial<FarmOrderRow> = {}): FarmOrderRow => ({
  id: 'o1',
  farm_id: FARM,
  buyer_name: 'Mila Kupac',
  buyer_email: 'mila@primjer.me',
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-10T09:00:00Z',
  request_id: 'r1',
  buyer_note: 'Dolazimo između 10 i 13',
  seller_note: null,
  order_items: [
    { id: 'i1', product_id: 'p1', name: 'Livadski med', unit: 'tegla', price_cents: 950, qty: 2 },
  ],
  ...over,
});
const order = (over: Partial<FarmOrderRow> = {}): FarmOrder => mapFarmOrder(row(over));

describe('fetchFarmOrders', () => {
  it('reads the orders of one farm with buyer, email and both messages', async () => {
    const { client, calls } = sellerClient({ 'orders.select': { data: [row()] } });
    const [o] = await fetchFarmOrders(client, FARM);
    expect(o).toMatchObject({
      buyerName: 'Mila Kupac',
      buyerEmail: 'mila@primjer.me',
      buyerNote: 'Dolazimo između 10 i 13',
      sellerNote: null,
      totalCents: 1900,
    });
    expect(calls[0].filters).toEqual([['farm_id', FARM]]);
  });

  it('throws when the request fails', async () => {
    const { client } = sellerClient({ 'orders.select': { error: { message: 'down' } } });
    await expect(fetchFarmOrders(client, FARM)).rejects.toThrow('down');
  });
});

describe('order of the list', () => {
  it('puts new orders first, finished ones last, newest first inside a group', () => {
    const mk = (id: string, status: OrderStatus, day: number) =>
      order({ id, status, created_at: `2026-12-${String(day).padStart(2, '0')}T09:00:00Z` });
    const sorted = sortFarmOrders([
      mk('done-new', 'picked_up', 9),
      mk('ready', 'ready', 5),
      mk('pending-old', 'pending', 1),
      mk('cancelled', 'cancelled', 8),
      mk('confirmed', 'confirmed', 3),
      mk('pending-new', 'pending', 7),
    ]);
    expect(sorted.map((o) => o.id)).toEqual([
      'pending-new',
      'pending-old',
      'confirmed',
      'ready',
      'done-new',
      'cancelled',
    ]);
  });

  it('does not change the list it was given', () => {
    const list = [order({ id: 'a', status: 'picked_up' }), order({ id: 'b' })];
    sortFarmOrders(list);
    expect(list.map((o) => o.id)).toEqual(['a', 'b']);
  });

  it('knows which orders are finished and the next step of each', () => {
    expect(isFinished('picked_up')).toBe(true);
    expect(isFinished('cancelled')).toBe(true);
    expect(isFinished('ready')).toBe(false);
    expect(NEXT_STATUS).toEqual({ pending: 'confirmed', confirmed: 'ready', ready: 'picked_up' });
  });
});

describe('changeOrder', () => {
  const shown = order();

  it('writes status and reply for that order, only while it is still in the shown status', async () => {
    const saved = row({ status: 'confirmed', seller_note: 'Čekamo vas' });
    const { client, calls } = sellerClient({ 'orders.update': { data: [saved] } });
    const res = await changeOrder(client, shown, { status: 'confirmed', note: '  Čekamo vas  ' });
    expect(res).toMatchObject({ status: 'confirmed', sellerNote: 'Čekamo vas' });
    expect(calls[0].payload).toEqual({ status: 'confirmed', seller_note: 'Čekamo vas' });
    expect(calls[0].filters).toEqual([
      ['id', 'o1'],
      ['status', 'pending'], // "if nothing happened meanwhile"
    ]);
  });

  it('an empty reply is sent as null (the reply is removed)', async () => {
    const { client, calls } = sellerClient({
      'orders.update': { data: [row({ status: 'confirmed' })] },
    });
    await changeOrder(client, shown, { status: 'confirmed', note: '   ' });
    expect(calls[0].payload).toEqual({ status: 'confirmed', seller_note: null });
  });

  it("says 'stale' and writes nothing when the order is no longer in the shown status", async () => {
    // no row matched `status = pending`: the buyer cancelled meanwhile
    const { client, calls } = sellerClient({ 'orders.update': { data: [] } });
    expect(await changeOrder(client, shown, { status: 'confirmed', note: '' })).toBe('stale');
    expect(calls.filter((c) => c.op === 'update')).toHaveLength(1);
  });

  it('turns a refusal into a message and does not read again', async () => {
    const { client, calls } = sellerClient({ 'orders.update': refused('42501', 403) });
    await expect(changeOrder(client, shown, { status: 'confirmed', note: '' })).rejects.toThrow(
      'Nemaš pravo',
    );
    expect(calls.filter((c) => c.op === 'select')).toHaveLength(0);
  });

  it('a reply that is too long is explained', async () => {
    const { client } = sellerClient({
      'orders.update': {
        error: { message: 'violates check constraint "orders_seller_note_len"', code: '23514' },
        status: 400,
      },
    });
    await expect(changeOrder(client, shown, { status: 'confirmed', note: 'x' })).rejects.toThrow(
      'najviše 300',
    );
  });

  describe('when the answer is lost, the order is read again', () => {
    it.each([
      ['the connection dropped', lost],
      ['the server answered 503', serverError(503)],
    ])('%s, and the change is there: it counts as saved', async (_n, answer) => {
      const { client, calls } = sellerClient({
        'orders.update': answer,
        'orders.select': { data: row({ status: 'confirmed', seller_note: 'Ok' }) },
      });
      const res = await changeOrder(client, shown, { status: 'confirmed', note: 'Ok' });
      expect(res).toMatchObject({ status: 'confirmed', sellerNote: 'Ok' });
      expect(calls.filter((c) => c.op === 'update')).toHaveLength(1); // never sent twice
      expect(calls.find((c) => c.op === 'select')!.filters).toEqual([['id', 'o1']]);
    });

    it('the order still has the old status: nothing was saved, and the seller is told', async () => {
      const { client } = sellerClient({
        'orders.update': lost,
        'orders.select': { data: row() },
      });
      await expect(changeOrder(client, shown, { status: 'confirmed', note: '' })).rejects.toThrow(
        'nije sačuvana',
      );
    });

    it('the order is in another status now (buyer cancelled): stale', async () => {
      const { client } = sellerClient({
        'orders.update': lost,
        'orders.select': { data: row({ status: 'cancelled' }) },
      });
      expect(await changeOrder(client, shown, { status: 'confirmed', note: '' })).toBe('stale');
    });

    it('the order cannot be read either: the seller is told it is unknown, nothing is claimed', async () => {
      const { client } = sellerClient({ 'orders.update': lost, 'orders.select': lost });
      await expect(changeOrder(client, shown, { status: 'confirmed', note: '' })).rejects.toThrow(
        'Ne znamo da li je promjena sačuvana',
      );
    });

    it('a reply edit with the same status is compared by the reply', async () => {
      const confirmed = order({ status: 'confirmed', seller_note: 'Staro' });
      const { client } = sellerClient({
        'orders.update': lost,
        'orders.select': { data: row({ status: 'confirmed', seller_note: 'Novo' }) },
      });
      const res = await changeOrder(client, confirmed, { status: 'confirmed', note: 'Novo' });
      expect(res).toMatchObject({ sellerNote: 'Novo' });
    });
  });
});

describe('orderChangeMessage', () => {
  it('only the length check of the reply says it is too long', () => {
    const other = { message: 'violates check constraint "orders_buyer_note_len"', code: '23514' };
    expect(orderChangeMessage(other)).not.toContain('predugačka');
    expect(orderChangeMessage(other)).toContain('nije sačuvana');
  });

  it.each([
    [{ message: 'the reply can no longer be changed' }, 'završena'],
    [{ message: 'only the farm can write the reply', code: '42501' }, 'Nemaš pravo'],
    [{ message: 'invalid order status change: pending -> ready' }, 'nije dozvoljena'],
    [{ message: 'timeout' }, 'nije sačuvana'],
  ])('%j', (err, part) => {
    expect(orderChangeMessage(err)).toContain(part);
  });
});
