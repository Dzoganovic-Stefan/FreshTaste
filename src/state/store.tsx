import { createContext, useCallback, useContext, useMemo, useReducer, useState } from 'react';

import { sampleCatalog } from '@/data/catalog';
import type { CartLine, Order } from '@/data/types';

import { buildOrders, type CartAction, cartReducer, groupCart } from './cart-logic';

type Store = {
  cart: CartLine[];
  dispatch: (a: CartAction) => void;
  orders: Order[];
  /** Creates one order per farm in the cart, clears the cart, returns the new orders. */
  placeOrders: (pickupDates: Record<string, string | undefined>) => Order[];
};

const StoreContext = createContext<Store | null>(null);

let seq = 0;
const newId = () => `ord-${Date.now().toString(36)}-${++seq}`;

/** In-memory cart and orders until Supabase (plan step 3) stores orders server-side. */
export function StoreProvider({
  children,
  initialCart = [],
}: {
  children: React.ReactNode;
  initialCart?: CartLine[];
}) {
  const [cart, dispatch] = useReducer(cartReducer, initialCart);
  const [orders, setOrders] = useState<Order[]>([]);

  const placeOrders = useCallback(
    (pickupDates: Record<string, string | undefined>) => {
      const created = buildOrders(groupCart(cart, sampleCatalog), pickupDates, new Date(), newId);
      setOrders((o) => [...created, ...o]);
      dispatch({ type: 'clear' });
      return created;
    },
    [cart],
  );

  const value = useMemo(
    () => ({ cart, dispatch, orders, placeOrders }),
    [cart, orders, placeOrders],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error('useStore must be used inside <StoreProvider>');
  return s;
}
