import { fireEvent, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/(tabs)/index';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) =>
      jest.requireActual('@/test-focus').useFocusEffect(effect),
  };
});

it('shows nearby farms, categories and in-stock products with price and km', async () => {
  await renderApp(<HomeScreen />);
  expect(screen.getByText('Farme u blizini')).toBeTruthy();
  expect(screen.getByLabelText('Povrće')).toBeTruthy();
  expect(screen.getByText('Livadski med')).toBeTruthy();
  expect(screen.getAllByText(/Pčelinjak Brdo · \d+,\d km/)).toHaveLength(2); // two honeys
  expect(screen.queryByText('Kajmak')).toBeNull(); // out of stock
});

it('filters by category and toggles back', async () => {
  await renderApp(<HomeScreen />);
  await fireEvent.press(screen.getByLabelText('Povrće'));
  expect(screen.getByText('Paradajz')).toBeTruthy();
  expect(screen.queryByText('Livadski med')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Povrće'));
  expect(screen.getByText('Livadski med')).toBeTruthy();
});

it('searches by name and shows an empty state', async () => {
  await renderApp(<HomeScreen />);
  await fireEvent.changeText(screen.getByLabelText('Pretraga'), 'sir');
  expect(screen.getByText('Njeguški sir')).toBeTruthy();
  expect(screen.queryByText('Paradajz')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Pretraga'), 'banane');
  expect(screen.getByText('Nema proizvoda za ovu pretragu.')).toBeTruthy();
});

it('adds a product to the cart from its card', async () => {
  const { useStore } = jest.requireActual('@/state/store');
  let count = 0;
  function Probe() {
    count = useStore().cart.reduce((n: number, l: { qty: number }) => n + l.qty, 0);
    return null;
  }
  await renderApp(
    <>
      <HomeScreen />
      <Probe />
    </>,
  );
  await fireEvent.press(screen.getByLabelText('Dodaj u korpu: Paradajz'));
  await fireEvent.press(screen.getByLabelText('Dodaj u korpu: Paradajz'));
  expect(count).toBe(2);
});
