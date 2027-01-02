import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useRef, useState } from 'react';

import { fetchFarmOrders } from '@/data/seller-orders';
import type { FarmOrder } from '@/data/types';

export type FarmOrdersState =
  | { status: 'loading'; orders: FarmOrder[] }
  | { status: 'error'; orders: FarmOrder[] }
  | { status: 'ready'; orders: FarmOrder[] };

/**
 * The orders of the seller's farm. `load` is silent: it never shows a loading state once the list is
 * there, and a failed load keeps the list that is already on the screen.
 * An answer of a load that STARTED before the latest local change (`replace`) is dropped, so a slow
 * poll cannot bring back an older status.
 */
export function useFarmOrders(client: SupabaseClient | null, farmId: string) {
  const [state, setState] = useState<FarmOrdersState>({ status: 'loading', orders: [] });
  const changes = useRef(0);

  /**
   * Resolves to true when the orders that were read are now on the screen. False: the request failed, or
   * its answer was dropped because of a newer local change; the list is as it was.
   */
  const load = useCallback(async (): Promise<boolean> => {
    if (!client) return false;
    const started = changes.current;
    try {
      const orders = await fetchFarmOrders(client, farmId);
      if (started !== changes.current) return false;
      setState({ status: 'ready', orders });
      return true;
    } catch {
      setState((s) => (s.status === 'ready' ? s : { status: 'error', orders: s.orders }));
      return false;
    }
  }, [client, farmId]);

  /** Puts one order, as the server returned it after a change, into the list. */
  const replace = useCallback((order: FarmOrder) => {
    changes.current += 1;
    setState((s) => ({
      status: 'ready',
      orders: s.orders.some((o) => o.id === order.id)
        ? s.orders.map((o) => (o.id === order.id ? order : o))
        : [order, ...s.orders],
    }));
  }, []);

  /** Call before a change is sent: polls that are already running must not overwrite its result. */
  const markChange = useCallback(() => {
    changes.current += 1;
  }, []);

  return { state, load, replace, markChange };
}
