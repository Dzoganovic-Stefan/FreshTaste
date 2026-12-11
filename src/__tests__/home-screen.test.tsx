import { fireEvent, render, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/(tabs)/index';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text>,
    router: { push: jest.fn() },
  };
});

it('shows nearby farms, categories and in-stock products with price and km', async () => {
  await render(<HomeScreen />);
  expect(screen.getByText('Farme u blizini')).toBeTruthy();
  expect(screen.getByLabelText('Povrće')).toBeTruthy();
  expect(screen.getByText('Livadski med')).toBeTruthy();
  expect(screen.getAllByText(/Pčelinjak Brdo · \d+,\d km/)).toHaveLength(2); // two honeys
  expect(screen.queryByText('Kajmak')).toBeNull(); // out of stock
});

it('filters by category and toggles back', async () => {
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByLabelText('Povrće'));
  expect(screen.getByText('Paradajz')).toBeTruthy();
  expect(screen.queryByText('Livadski med')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Povrće'));
  expect(screen.getByText('Livadski med')).toBeTruthy();
});

it('searches by name and shows an empty state', async () => {
  await render(<HomeScreen />);
  await fireEvent.changeText(screen.getByLabelText('Pretraga'), 'sir');
  expect(screen.getByText('Njeguški sir')).toBeTruthy();
  expect(screen.queryByText('Paradajz')).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Pretraga'), 'banane');
  expect(screen.getByText('Nema proizvoda za ovu pretragu.')).toBeTruthy();
});
