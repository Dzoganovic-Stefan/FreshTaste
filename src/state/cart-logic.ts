import type { Catalog } from '@/data/catalog';
import type { CartLine, Farm, Order, Product } from '@/data/types';

export type CartAction =
  | { type: 'add'; productId: string }
  | { type: 'setQty'; productId: string; qty: number }
  | { type: 'replace'; lines: CartLine[] }
  | { type: 'clear' };

export function cartReducer(lines: CartLine[], a: CartAction): CartLine[] {
  switch (a.type) {
    case 'add': {
      const hit = lines.find((l) => l.productId === a.productId);
      return hit
        ? lines.map((l) => (l === hit ? { ...l, qty: l.qty + 1 } : l))
        : [...lines, { productId: a.productId, qty: 1 }];
    }
    case 'setQty':
      return a.qty <= 0
        ? lines.filter((l) => l.productId !== a.productId)
        : lines.map((l) => (l.productId === a.productId ? { ...l, qty: Math.min(a.qty, 99) } : l));
    case 'replace':
      return a.lines;
    case 'clear':
      return [];
  }
}

export type CartGroup = {
  farm: Farm;
  items: { product: Product; qty: number; lineCents: number }[];
  subtotalCents: number;
};

/** Cart lines grouped by farm (one future order per farm), in cart order. */
export function groupCart(lines: CartLine[], catalog: Catalog): CartGroup[] {
  const groups = new Map<string, CartGroup>();
  for (const l of lines) {
    const product = catalog.products.find((p) => p.id === l.productId);
    const farm = product && catalog.farms.find((f) => f.id === product.farmId);
    if (!product || !farm) continue;
    const g = groups.get(farm.id) ?? { farm, items: [], subtotalCents: 0 };
    const lineCents = product.priceCents * l.qty;
    g.items.push({ product, qty: l.qty, lineCents });
    g.subtotalCents += lineCents;
    groups.set(farm.id, g);
  }
  return [...groups.values()];
}

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.qty, 0);

/** One pending order per farm. Throws if any farm lacks a pickup date. */
export function buildOrders(
  groups: CartGroup[],
  pickupDates: Record<string, string | undefined>,
  now: Date,
  newId: () => string,
  notes: Record<string, string> = {},
): Order[] {
  return groups.map((g) => {
    const pickupDate = pickupDates[g.farm.id];
    if (!pickupDate) throw new Error(`missing pickup date for ${g.farm.name}`);
    return {
      id: newId(),
      farmId: g.farm.id,
      lines: g.items.map((i) => ({
        productId: i.product.id,
        name: i.product.name,
        unit: i.product.unit,
        qty: i.qty,
        priceCents: i.product.priceCents,
      })),
      totalCents: g.subtotalCents,
      pickupDate,
      status: 'pending',
      createdAt: now.toISOString(),
      buyerNote: notes[g.farm.id] ?? null,
      sellerNote: null,
    };
  });
}
