import { render } from '@testing-library/react-native';

import type { CartLine } from '@/data/types';
import { StoreProvider } from '@/state/store';

/** Render inside the app-wide providers (cart/orders store). */
export function renderApp(ui: React.ReactElement, initialCart?: CartLine[]) {
  return render(<StoreProvider initialCart={initialCart}>{ui}</StoreProvider>);
}
