import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';

import type { Catalog } from '@/data/catalog';
import { useCatalog } from '@/data/catalog-provider';
import { fetchMyOrders, placeOrdersRemote } from '@/data/orders';
import type { CartLine, Order } from '@/data/types';
import { newUuid } from '@/lib/ids';

import { useAuth } from './auth';
import { buildOrders, type CartAction, cartReducer, groupCart } from './cart-logic';
import { checkoutFingerprint, cleanNotes, parseAttempt, type CheckoutAttempt } from './checkout';

export type OrdersStatus = 'idle' | 'loading' | 'ready' | 'error';

type Store = {
  cart: CartLine[];
  dispatch: (a: CartAction) => void;
  orders: Order[];
  /** idle = not applicable (sample mode or signed out); loading/error/ready = orders in Supabase. */
  ordersStatus: OrdersStatus;
  /** Reload the signed-in user's orders from Supabase (retry after an error). */
  refreshOrders: () => void;
  /**
   * Silent reload (when the orders screen opens and every 30 s): no loading state, and a failure keeps
   * the orders that are already shown.
   */
  syncOrders: () => Promise<void>;
  /**
   * Creates one order per farm and clears the cart. Signed in: through public.place_orders in
   * Supabase. Sample mode (no keys): in memory. Rejects with a message meant for the screen.
   * `notes`: an optional message per farm id ("Dolazimo između 10 i 13").
   */
  placeOrders: (
    pickupDates: Record<string, string | undefined>,
    notes?: Record<string, string | undefined>,
  ) => Promise<void>;
};

const StoreContext = createContext<Store | null>(null);

const CART_KEY = 'freshtaste.cart.v1';
const ATTEMPT_KEY = 'freshtaste.checkout.v1';

/** Stored cart → valid lines for products that still exist in the catalog. */
export function parseStoredCart(raw: string | null, catalog: Catalog): CartLine[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.filter(
      (l): l is CartLine =>
        !!l &&
        typeof l.productId === 'string' &&
        Number.isInteger(l.qty) &&
        l.qty >= 1 &&
        l.qty <= 99 &&
        catalog.products.some((p) => p.id === l.productId),
    );
  } catch {
    return [];
  }
}

let seq = 0;
const newId = () => `ord-${Date.now().toString(36)}-${++seq}`;

type Fetched = { userId: string; status: 'ready' | 'error'; orders: Order[] };

/**
 * Cart (optionally kept across restarts: the magic link may reopen the app) and orders.
 * Signed-in orders live in Supabase; without Supabase keys they stay in memory.
 */
export function StoreProvider({
  children,
  initialCart = [],
  persistCart = false,
}: {
  children: React.ReactNode;
  initialCart?: CartLine[];
  persistCart?: boolean;
}) {
  const { catalog } = useCatalog();
  const { client, user } = useAuth();
  const userId = user?.id;
  const remote = !!client && !!userId;

  const [cart, dispatch] = useReducer(cartReducer, initialCart);
  const [hydrated, setHydrated] = useState(!persistCart);
  const [startCatalog] = useState(catalog);
  // Key of the checkout in progress. Kept with the cart, so a retry after a restart reuses it.
  const attempt = useRef<CheckoutAttempt | null>(null);

  useEffect(() => {
    if (!persistCart) return;
    let cancelled = false;
    Promise.all([AsyncStorage.getItem(CART_KEY), AsyncStorage.getItem(ATTEMPT_KEY)])
      .then(([cartRaw, attemptRaw]) => ({
        lines: parseStoredCart(cartRaw, startCatalog),
        stored: parseAttempt(attemptRaw),
      }))
      .catch(() => ({ lines: [] as CartLine[], stored: null }))
      .then(({ lines, stored }) => {
        if (cancelled) return;
        attempt.current ??= stored;
        dispatch({ type: 'replace', lines });
        setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [persistCart, startCatalog]);

  useEffect(() => {
    if (persistCart && hydrated)
      AsyncStorage.setItem(CART_KEY, JSON.stringify(cart)).catch(() => {});
  }, [cart, hydrated, persistCart]);

  const [localOrders, setLocalOrders] = useState<Order[]>([]);
  const [fetched, setFetched] = useState<Fetched | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  // Counts local changes (a placed order). A silent reload that STARTED before one is dropped.
  const changes = useRef(0);

  useEffect(() => {
    if (!client || !userId) return;
    let cancelled = false;
    fetchMyOrders(client).then(
      (orders) => !cancelled && setFetched({ userId, status: 'ready', orders }),
      () => !cancelled && setFetched({ userId, status: 'error', orders: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, userId, reloadTick]);

  const mine = fetched && fetched.userId === userId ? fetched : null; // never show another user's orders
  const remoteOrders = mine?.orders;
  const orders = useMemo(
    () => (remote ? (remoteOrders ?? []) : localOrders),
    [remote, remoteOrders, localOrders],
  );
  const ordersStatus: OrdersStatus = !remote ? 'idle' : (mine?.status ?? 'loading');

  const refreshOrders = useCallback(() => {
    setFetched(null);
    setReloadTick((n) => n + 1);
  }, []);

  const syncOrders = useCallback(async () => {
    if (!client || !userId) return;
    const started = changes.current;
    try {
      const orders = await fetchMyOrders(client);
      if (started === changes.current) setFetched({ userId, status: 'ready', orders });
    } catch {
      // keep what is shown; the next round tries again
    }
  }, [client, userId]);

  const placeOrders = useCallback(
    async (
      pickupDates: Record<string, string | undefined>,
      notes?: Record<string, string | undefined>,
    ) => {
      const groups = groupCart(cart, catalog);
      const farmNotes = cleanNotes(
        notes,
        groups.map((g) => g.farm.id),
      );
      if (client && userId) {
        changes.current += 1;
        const fingerprint = checkoutFingerprint(cart, pickupDates);
        if (attempt.current?.fingerprint !== fingerprint) {
          attempt.current = { fingerprint, requestId: newUuid() };
        }
        // The key is fixed BEFORE the first await, so two quick presses share one key.
        const { requestId } = attempt.current;
        const stored = JSON.stringify(attempt.current);
        // Written on every press (an earlier write may have failed) and awaited, so a restart right
        // after the send still finds the key. If the write fails the order is sent anyway.
        if (persistCart) await AsyncStorage.setItem(ATTEMPT_KEY, stored).catch(() => {});
        let fresh: Order[] | null = null;
        try {
          await placeOrdersRemote(client, cart, pickupDates, requestId, farmNotes);
        } catch (e) {
          // The answer may have been lost on the way. Reload the orders first: if the earlier
          // send went through, the buyer sees it and the cart is done.
          fresh = await fetchMyOrders(client).catch(() => null);
          if (fresh) setFetched({ userId, status: 'ready', orders: fresh });
          if (!fresh?.some((o) => o.requestId === requestId)) throw e;
        }
        attempt.current = null;
        if (persistCart) AsyncStorage.removeItem(ATTEMPT_KEY).catch(() => {});
        dispatch({ type: 'clear' });
        changes.current += 1;
        try {
          setFetched({ userId, status: 'ready', orders: fresh ?? (await fetchMyOrders(client)) });
        } catch {
          setFetched({ userId, status: 'error', orders: [] });
        }
        return;
      }
      if (client) throw new Error('Prijavi se da naručiš.');
      const created = buildOrders(groups, pickupDates, new Date(), newId, farmNotes);
      setLocalOrders((o) => [...created, ...o]);
      dispatch({ type: 'clear' });
    },
    [cart, catalog, client, userId, persistCart],
  );

  const value = useMemo(
    () => ({ cart, dispatch, orders, ordersStatus, refreshOrders, syncOrders, placeOrders }),
    [cart, orders, ordersStatus, refreshOrders, syncOrders, placeOrders],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}
