import type { SupabaseClient } from '@supabase/supabase-js';
import { render } from '@testing-library/react-native';

import { sampleCatalog, type Catalog } from '@/data/catalog';
import { CatalogProvider } from '@/data/catalog-provider';
import type { CartLine } from '@/data/types';
import { AuthProvider, type AuthUser, type Profile } from '@/state/auth';
import { StoreProvider } from '@/state/store';

export type RenderOptions = {
  catalog?: Catalog;
  /** Fake Supabase client. Omit for sample-data mode (no keys): ordering stays in memory. */
  client?: SupabaseClient | null;
  /** Signed-in user; omit for signed out. */
  user?: AuthUser | null;
  profile?: Profile | null;
  /** Keep the cart in AsyncStorage (the app does; tests opt in). */
  persistCart?: boolean;
};

/** Render inside the app-wide providers (catalog, auth, cart/orders store), on sample data by default. */
export function renderApp(
  ui: React.ReactElement,
  initialCart?: CartLine[],
  {
    catalog = sampleCatalog,
    client = null,
    user = null,
    profile = null,
    persistCart = false,
  }: RenderOptions = {},
) {
  return render(
    <CatalogProvider initialCatalog={catalog}>
      <AuthProvider client={client} initial={{ user, profile }}>
        <StoreProvider initialCart={initialCart} persistCart={persistCart}>
          {ui}
        </StoreProvider>
      </AuthProvider>
    </CatalogProvider>,
  );
}
