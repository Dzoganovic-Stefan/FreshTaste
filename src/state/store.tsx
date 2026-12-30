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
import { checkoutFingerprint, parseAttempt, type CheckoutAttempt } from './checkout';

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
   * Creates one order per farm and clears the cart. Signed in: through public.place_orders in
   * Supabase. Sample mode (no keys): in memory. Rejects with a message meant for the screen.
   */
  placeOrders: (pickupDates: Record<string, string | undefined>) => Promise<void>;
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

  const placeOrders = useCallback(
    async (pickupDates: Record<string, string | undefined>) => {
      if (client && userId) {
        const fingerprint = checkoutFingerprint(cart, pickupDates);
        if (attempt.current?.fingerprint !== fingerprint) {
          attempt.current = { fingerprint, requestId: newUuid() };
          if (persistCart) {
            AsyncStorage.setItem(ATTEMPT_KEY, JSON.stringify(attempt.current)).catch(() => {});
          }
        }
        const { requestId } = attempt.current;
        let fresh: Order[] | null = null;
        try {
          await placeOrdersRemote(client, cart, pickupDates, requestId);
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
        try {
          setFetched({ userId, status: 'ready', orders: fresh ?? (await fetchMyOrders(client)) });
        } catch {
          setFetched({ userId, status: 'error', orders: [] });
        }
        return;
      }
      if (client) throw new Error('Prijavi se da naručiš.');
      const created = buildOrders(groupCart(cart, catalog), pickupDates, new Date(), newId);
      setLocalOrders((o) => [...created, ...o]);
      dispatch({ type: 'clear' });
    },
    [cart, catalog, client, userId, persistCart],
  );

  const value = useMemo(
    () => ({ cart, dispatch, orders, ordersStatus, refreshOrders, placeOrders }),
    [cart, orders, ordersStatus, refreshOrders, placeOrders],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}
