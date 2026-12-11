import { sampleCatalog } from '@/data/catalog';

import { buildOrders, cartCount, cartReducer, groupCart } from './cart-logic';

it('adds, increments, sets and removes lines', () => {
  let c = cartReducer([], { type: 'add', productId: 'p1' });
  c = cartReducer(c, { type: 'add', productId: 'p1' });
  c = cartReducer(c, { type: 'add', productId: 'p2' });
  expect(c).toEqual([
    { productId: 'p1', qty: 2 },
    { productId: 'p2', qty: 1 },
  ]);
  c = cartReducer(c, { type: 'setQty', productId: 'p1', qty: 5 });
  expect(cartCount(c)).toBe(6);
  c = cartReducer(c, { type: 'setQty', productId: 'p2', qty: 0 });
  expect(c).toEqual([{ productId: 'p1', qty: 5 }]);
  expect(cartReducer(c, { type: 'clear' })).toEqual([]);
});

it('groups by farm with integer-cent subtotals', () => {
  const groups = groupCart(
    [
      { productId: 'p1', qty: 2 }, // med 9,50 × 2, Pčelinjak
      { productId: 'p2', qty: 3 }, // paradajz 4,50 × 3, Zelena dolina
      { productId: 'p9', qty: 1 }, // kestenov med 11,00, Pčelinjak
    ],
    sampleCatalog,
  );
  expect(groups.map((g) => [g.farm.name, g.subtotalCents])).toEqual([
    ['Pčelinjak Brdo', 3000],
    ['Zelena dolina', 1350],
  ]);
});

it('builds one pending order per farm and requires a pickup date for each', () => {
  const groups = groupCart(
    [
      { productId: 'p1', qty: 1 },
      { productId: 'p2', qty: 2 },
    ],
    sampleCatalog,
  );
  let n = 0;
  const now = new Date('2026-12-10T10:00:00Z');
  const orders = buildOrders(groups, { f1: '2026-12-12', f2: '2026-12-10' }, now, () => `o${++n}`);
  expect(orders).toHaveLength(2);
  expect(orders.map((o) => [o.id, o.farmId, o.totalCents, o.pickupDate, o.status])).toEqual([
    ['o1', 'f1', 950, '2026-12-12', 'pending'],
    ['o2', 'f2', 900, '2026-12-10', 'pending'],
  ]);
  expect(() => buildOrders(groups, { f1: '2026-12-12' }, now, () => 'x')).toThrow(/Zelena dolina/);
});
