import type { Order, OrderStatus } from './types';

export type OrderGroup = { title: string; orders: Order[] };

const GROUPS: { title: string; statuses: OrderStatus[] }[] = [
  { title: 'Na čekanju', statuses: ['pending'] },
  { title: 'U toku', statuses: ['confirmed', 'ready'] },
  { title: 'Završene', statuses: ['picked_up', 'cancelled'] },
];

/** The buyer's orders as the screen shows them: fixed groups, newest first, empty groups left out. */
export function groupOrders(orders: Order[]): OrderGroup[] {
  return GROUPS.map((g) => ({
    title: g.title,
    orders: orders
      .filter((o) => g.statuses.includes(o.status))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
  })).filter((g) => g.orders.length > 0);
}
