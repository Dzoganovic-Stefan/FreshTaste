import { render } from '@testing-library/react-native';

import { sampleCatalog, type Catalog } from '@/data/catalog';
import { CatalogProvider } from '@/data/catalog-provider';
import type { CartLine } from '@/data/types';
import { StoreProvider } from '@/state/store';

/** Render inside the app-wide providers (catalog + cart/orders store), on sample data by default. */
export function renderApp(
  ui: React.ReactElement,
  initialCart?: CartLine[],
  catalog: Catalog = sampleCatalog,
) {
  return render(
    <CatalogProvider initialCatalog={catalog}>
      <StoreProvider initialCart={initialCart}>{ui}</StoreProvider>
    </CatalogProvider>,
  );
}
