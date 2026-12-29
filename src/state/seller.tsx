import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { fetchMyFarm, fetchMyProducts } from '@/data/seller';
import type { OwnFarm, Product } from '@/data/types';

import { useAuth } from './auth';

type SellerState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; farm: OwnFarm | null; products: Product[] };

type SellerValue = {
  state: SellerState;
  /** Loads the seller's farm and products again (after a save, or the retry button). */
  reload: () => Promise<void>;
};

const SellerContext = createContext<SellerValue | null>(null);

/** The signed-in seller's own farm (waiting or approved) and products. Used by the seller screens only. */
async function loadSeller(client: SupabaseClient, userId: string) {
  const farm = await fetchMyFarm(client, userId);
  const products = farm ? await fetchMyProducts(client, farm.id) : [];
  return { farm, products };
}

export function SellerProvider({ children }: { children: React.ReactNode }) {
  const { client, user } = useAuth();
  const userId = user?.id;
  const [state, setState] = useState<SellerState>({ status: 'loading' });

  useEffect(() => {
    if (!client || !userId) return;
    let cancelled = false;
    loadSeller(client, userId).then(
      (r) => !cancelled && setState({ status: 'ready', ...r }),
      () => !cancelled && setState({ status: 'error' }),
    );
    return () => {
      cancelled = true;
    };
  }, [client, userId]);

  const reload = useCallback(async () => {
    if (!client || !userId) return;
    try {
      setState({ status: 'ready', ...(await loadSeller(client, userId)) });
    } catch {
      setState({ status: 'error' });
    }
  }, [client, userId]);

  const value = useMemo(() => ({ state, reload }), [state, reload]);
  return <SellerContext.Provider value={value}>{children}</SellerContext.Provider>;
}

export function useSeller(): SellerValue {
  const v = useContext(SellerContext);
  if (!v) throw new Error('useSeller must be used inside <SellerProvider>');
  return v;
}
