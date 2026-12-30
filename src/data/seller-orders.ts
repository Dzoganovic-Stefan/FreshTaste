import type { SupabaseClient } from '@supabase/supabase-js';

import { FARM_ORDER_COLUMNS, mapFarmOrder, type FarmOrderRow } from './orders';
import { send, writeOutcome } from './outcome';
import type { FarmOrder, OrderStatus } from './types';

/** Orders of one farm (RLS lets only the owner read them), newest first. */
export async function fetchFarmOrders(
  client: SupabaseClient,
  farmId: string,
): Promise<FarmOrder[]> {
  const { data, error } = await client
    .from('orders')
    .select(FARM_ORDER_COLUMNS)
    .eq('farm_id', farmId)
    .order('created_at', { ascending: false })
    .order('name', { referencedTable: 'order_items' })
    .returns<FarmOrderRow[]>();
  if (error) throw new Error(error.message);
  return data.map(mapFarmOrder);
}

export const isFinished = (s: OrderStatus) => s === 'picked_up' || s === 'cancelled';

const RANK: Record<OrderStatus, number> = {
  pending: 0,
  confirmed: 1,
  ready: 2,
  picked_up: 3,
  cancelled: 3,
};

/** New orders first, then confirmed and ready ones, finished ones at the bottom; newest first inside a group. */
export function sortFarmOrders(orders: FarmOrder[]): FarmOrder[] {
  return [...orders].sort(
    (a, b) => RANK[a.status] - RANK[b.status] || b.createdAt.localeCompare(a.createdAt),
  );
}

/** The next status the farm can set from `status` (the happy path), or null when finished. */
export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: 'confirmed',
  confirmed: 'ready',
  ready: 'picked_up',
};

export function orderChangeMessage(e: { message: string; code?: string }): string {
  const m = e.message.toLowerCase();
  if (m.includes('seller_note_len') || m.includes('check constraint')) {
    return 'Poruka je predugačka (najviše 300 znakova).';
  }
  if (m.includes('no longer be changed')) {
    return 'Narudžba je završena: poruka se više ne mijenja.';
  }
  if (e.code === '42501') return 'Nemaš pravo da mijenjaš ovu narudžbu.';
  if (m.includes('invalid order status change')) {
    return 'Ta promjena statusa nije dozvoljena. Osvježi listu.';
  }
  return 'Promjena nije sačuvana. Provjeri vezu i pokušaj ponovo.';
}

const UNKNOWN =
  'Ne znamo da li je promjena sačuvana jer je veza pala. Osvježi listu i provjeri status.';

export type OrderChange = { status: OrderStatus; note: string };

/**
 * Sets a new status and/or the reply of one order.
 *
 * The write names the status the farm is looking at (`... where status = <shown>`), so it only goes
 * through if the order is still in that state. If it is not (the buyer cancelled meanwhile), nothing is
 * written and the result is `'stale'`; the caller reloads and tells the farm.
 * If no answer comes back, the order is read again: when it holds the change, it counts as saved.
 * Throws an Error with a message for the screen when the change was refused or cannot be confirmed.
 */
export async function changeOrder(
  client: SupabaseClient,
  shown: FarmOrder,
  change: OrderChange,
): Promise<FarmOrder | 'stale'> {
  const note = change.note.trim() || null;
  const res = await send(() =>
    client
      .from('orders')
      .update({ status: change.status, seller_note: note })
      .eq('id', shown.id)
      .eq('status', shown.status)
      .select(FARM_ORDER_COLUMNS)
      .returns<FarmOrderRow[]>(),
  );
  const outcome = writeOutcome(res);
  if (outcome === 'ok') {
    const row = res.data?.[0];
    return row ? mapFarmOrder(row) : 'stale'; // no row matched: the status is no longer the shown one
  }
  if (outcome === 'rejected') throw new Error(orderChangeMessage(res.error!));

  // The answer may have been lost on the way: read the order again before deciding.
  const again = await send(() =>
    client.from('orders').select(FARM_ORDER_COLUMNS).eq('id', shown.id).maybeSingle<FarmOrderRow>(),
  );
  if (again.error) throw new Error(UNKNOWN);
  if (!again.data) return 'stale';
  const fresh = mapFarmOrder(again.data);
  if (fresh.status === change.status && (fresh.sellerNote ?? null) === note) return fresh;
  if (fresh.status !== shown.status) return 'stale';
  throw new Error('Promjena nije sačuvana. Provjeri vezu i pokušaj ponovo.');
}
