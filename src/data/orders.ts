import type { SupabaseClient } from '@supabase/supabase-js';

import { limitMessage } from './limits';
import { send, writeOutcome } from './outcome';
import type { CartLine, FarmOrder, Order, OrderStatus } from './types';

const ITEM_COLUMNS = 'order_items(id, product_id, name, unit, price_cents, qty)';

export const ORDER_COLUMNS = `id, farm_id, pickup_date, status, total_cents, created_at, request_id, buyer_note, seller_note, ${ITEM_COLUMNS}`;

/** What the farm reads: the same plus the buyer's name and email (RLS: only its own orders). */
export const FARM_ORDER_COLUMNS = `id, farm_id, buyer_name, buyer_email, pickup_date, status, total_cents, created_at, request_id, buyer_note, seller_note, ${ITEM_COLUMNS}`;

export type OrderRow = {
  id: string;
  farm_id: string;
  pickup_date: string;
  status: OrderStatus;
  total_cents: number;
  created_at: string;
  request_id: string | null;
  buyer_note?: string | null;
  seller_note?: string | null;
  order_items: {
    id: string;
    product_id: string | null;
    name: string;
    unit: string;
    price_cents: number;
    qty: number;
  }[];
};

export type FarmOrderRow = OrderRow & { buyer_name: string; buyer_email: string | null };

export function mapOrder(r: OrderRow): Order {
  return {
    id: r.id,
    farmId: r.farm_id,
    lines: r.order_items.map((i) => ({
      productId: i.product_id ?? i.id,
      name: i.name,
      unit: i.unit,
      qty: i.qty,
      priceCents: i.price_cents,
    })),
    totalCents: r.total_cents,
    pickupDate: r.pickup_date,
    status: r.status,
    createdAt: r.created_at,
    requestId: r.request_id,
    buyerNote: r.buyer_note ?? null,
    sellerNote: r.seller_note ?? null,
  };
}

export function mapFarmOrder(r: FarmOrderRow): FarmOrder {
  return { ...mapOrder(r), buyerName: r.buyer_name, buyerEmail: r.buyer_email ?? null };
}

/** Orders of the signed-in user (RLS limits the rows), newest first. */
export async function fetchMyOrders(client: SupabaseClient): Promise<Order[]> {
  const { data, error } = await client
    .from('orders')
    .select(ORDER_COLUMNS)
    .order('created_at', { ascending: false })
    .order('name', { referencedTable: 'order_items' })
    .returns<OrderRow[]>();
  if (error) throw new Error(error.message);
  return data.map(mapOrder);
}

/** Server-side error → message for the cart screen. */
export function orderErrorMessage(e: { message: string; code?: string }): string {
  const limit = limitMessage(e);
  if (limit) return limit;
  const m = e.message.toLowerCase();
  if (m.includes('product unavailable')) {
    return 'Neki proizvod u korpi više nije dostupan. Ukloni ga i pokušaj ponovo.';
  }
  if (m.includes('sellers cannot place') || e.code === '42501') {
    return 'Prodavački nalog ne može da naručuje. Prijavi se kao kupac.';
  }
  if (m.includes('request id')) {
    return 'Korpa se promijenila. Pokušaj ponovo.';
  }
  if (m.includes('note') && (m.includes('too long') || m.includes('invalid'))) {
    return 'Poruka farmi nije ispravna: najviše 300 znakova.';
  }
  if (m.includes('pickup date')) {
    return 'Izabrani termin preuzimanja više nije dostupan. Izaberi drugi.';
  }
  if (m.includes('not authenticated') || m.includes('profile missing') || e.code === '28000') {
    return 'Prijava je istekla. Prijavi se ponovo.';
  }
  return 'Narudžba nije poslata. Provjeri vezu i pokušaj ponovo.';
}

/**
 * Sends the whole cart to public.place_orders: one pending order per farm, all or nothing.
 * Prices and totals are decided by the database, never by the app.
 */
export async function placeOrdersRemote(
  client: SupabaseClient,
  cart: CartLine[],
  pickupDates: Record<string, string | undefined>,
  requestId?: string,
  notes?: Record<string, string>,
): Promise<void> {
  const { error } = await client.rpc('place_orders', {
    p_lines: cart.map((l) => ({ product_id: l.productId, qty: l.qty })),
    p_pickup_dates: Object.fromEntries(
      Object.entries(pickupDates).filter((e): e is [string, string] => !!e[1]),
    ),
    // Same key for the same cart and dates: a repeated send returns the first orders.
    ...(requestId ? { p_request_id: requestId } : {}),
    // One optional message per farm; left out when there is none, so the call stays as before.
    ...(notes && Object.keys(notes).length > 0 ? { p_notes: notes } : {}),
  });
  if (error) throw new Error(orderErrorMessage(error));
}

const CANCEL_UNKNOWN =
  'Ne znamo da li je otkazivanje sačuvano jer je veza pala. Osvježi listu i provjeri status.';
export const CANCEL_NOT_SAVED = 'Otkazivanje nije sačuvano. Provjeri vezu i pokušaj ponovo.';

/** Server-side refusal of a cancel → message for the orders screen. */
export function cancelErrorMessage(e: { message: string; code?: string }): string {
  if (e.code === '42501' || e.code === 'PGRST301' || e.message.toLowerCase().includes('jwt')) {
    return 'Prijava je istekla. Prijavi se ponovo.';
  }
  return CANCEL_NOT_SAVED;
}

/**
 * The buyer cancels one of their own orders.
 *
 * Only `status` is written, and only `where id = X and status = 'pending'`: if the farm answered
 * meanwhile, no row matches, nothing is written and the result is `'stale'` (the caller reloads and
 * tells the buyer). Never sends `seller_note`.
 * If no answer comes back, the order is read again before anything is decided: cancelled = done,
 * another status = `'stale'`, still pending = not saved. Throws an Error with a message for the screen
 * when the cancel was refused or its outcome cannot be known.
 */
export async function cancelOrder(client: SupabaseClient, id: string): Promise<Order | 'stale'> {
  const res = await send(() =>
    client
      .from('orders')
      .update({ status: 'cancelled' })
      .eq('id', id)
      .eq('status', 'pending')
      .select(ORDER_COLUMNS)
      .returns<OrderRow[]>(),
  );
  const outcome = writeOutcome(res);
  if (outcome === 'ok') {
    const row = res.data?.[0];
    return row ? mapOrder(row) : 'stale'; // no row matched: the order is no longer pending
  }
  if (outcome === 'rejected') {
    // The trigger names a status path that is closed: the order moved on, which is the stale case.
    if (res.error!.message.toLowerCase().includes('invalid order status change')) return 'stale';
    throw new Error(cancelErrorMessage(res.error!));
  }

  // The answer may have been lost on the way: read the order again before deciding.
  const again = await send(() =>
    client.from('orders').select(ORDER_COLUMNS).eq('id', id).maybeSingle<OrderRow>(),
  );
  if (again.error || !again.data) throw new Error(CANCEL_UNKNOWN);
  const fresh = mapOrder(again.data);
  if (fresh.status === 'cancelled') return fresh;
  if (fresh.status !== 'pending') return 'stale';
  throw new Error(CANCEL_NOT_SAVED);
}
