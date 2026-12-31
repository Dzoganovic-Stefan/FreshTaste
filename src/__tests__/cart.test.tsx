import { fireEvent, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import CartScreen from '@/app/(tabs)/cart';
import OrdersScreen from '@/app/orders';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    navigate: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => true,
  },
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('@/test-focus').useFocusEffect(effect),
}));

// Thursday 10 Dec 2026, 10:00
beforeAll(() =>
  jest.useFakeTimers({
    now: new Date(2026, 11, 10, 10),
    doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'nextTick', 'queueMicrotask'],
  }),
);
afterAll(() => jest.useRealTimers());

const twoFarms = [
  { productId: 'p1', qty: 2 }, // Livadski med 9,50 · Pčelinjak Brdo (Mon–Sat)
  { productId: 'p2', qty: 1 }, // Paradajz 4,50 · Zelena dolina (Tue, Thu, Sat)
];

it('shows an empty state', async () => {
  await renderApp(<CartScreen />);
  expect(screen.getByText('Korpa je prazna')).toBeTruthy();
});

it('groups by farm, totals in EUR, and edits quantities', async () => {
  await renderApp(<CartScreen />, twoFarms);
  expect(screen.getByText('Pčelinjak Brdo')).toBeTruthy();
  expect(screen.getByText('Zelena dolina')).toBeTruthy();
  expect(screen.getByText(/^23,50\s€$/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Više: Paradajz'));
  expect(screen.getByText(/^28,00\s€$/)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('Manje: Paradajz'));
  await fireEvent.press(screen.getByLabelText('Manje: Paradajz'));
  expect(screen.queryByText('Zelena dolina')).toBeNull();
  expect(screen.getAllByText(/^19,00\s€$/)).toHaveLength(2); // honey line + grand total
});

it('offers real pickup days per farm and requires one for each farm before ordering', async () => {
  await renderApp(
    <>
      <CartScreen />
      <OrdersScreen />
    </>,
    twoFarms,
  );
  // Zelena dolina picks up Tue/Thu/Sat 8–13: today (Thu) is still open
  expect(screen.getByLabelText('Zelena dolina: čet 10.12.')).toBeTruthy();
  expect(screen.getByLabelText('Zelena dolina: sub 12.12.')).toBeTruthy();
  expect(screen.queryByLabelText('Zelena dolina: pet 11.12.')).toBeNull();

  const cta = () => screen.getByRole('button', { name: /Naruči|Izaberi termin/ });
  expect(cta().props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByLabelText('Pčelinjak Brdo: pet 11.12.'));
  expect(cta().props.accessibilityState.disabled).toBe(true);
  await fireEvent.press(screen.getByLabelText('Zelena dolina: sub 12.12.'));
  expect(cta().props.accessibilityState.disabled).toBe(false);

  await fireEvent.press(cta());
  expect(router.push).toHaveBeenCalledWith('/orders');
  expect(screen.getByText('Korpa je prazna')).toBeTruthy();

  const honey = within(screen.getByLabelText('Narudžba Pčelinjak Brdo'));
  expect(honey.getByText('Čeka potvrdu farme')).toBeTruthy();
  expect(honey.getByText(/Ukupno 19,00\s€/)).toBeTruthy();
  expect(honey.getByText(/Preuzimanje pet 11\.12\./)).toBeTruthy();
  const veg = within(screen.getByLabelText('Narudžba Zelena dolina'));
  expect(veg.getByText(/Ukupno 4,50\s€/)).toBeTruthy();
  expect(veg.getByText(/Preuzimanje sub 12\.12\./)).toBeTruthy();
});
