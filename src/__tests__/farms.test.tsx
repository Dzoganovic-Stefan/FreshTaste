import { fireEvent, screen } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { router } from 'expo-router';

import FarmsScreen from '@/app/(tabs)/farms';
import FarmScreen from '@/app/farm/[id]';
import { renderApp } from '@/test-utils';

let mockId = 'f5';
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ id: mockId }),
}));

describe('farms list', () => {
  it('lists farms nearest first from the fallback location', async () => {
    await renderApp(<FarmsScreen />);
    const cards = screen.getAllByRole('button');
    const names = cards.map((c) => c.props.accessibilityLabel as string);
    expect(names[0]).toMatch(/^Pekara Kod Mila/); // closest to Podgorica centre
    expect(names.at(-1)).toMatch(/^Stari voćnjak/); // Bijelo Polje, farthest
    expect(screen.getByText(/od: Podgorica/)).toBeTruthy();
  });

  it('uses the phone location when permission is granted', async () => {
    jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValueOnce({
      granted: true,
    } as never);
    jest.mocked(Location.getLastKnownPositionAsync).mockResolvedValueOnce({
      coords: { latitude: 43.04, longitude: 19.75 }, // Bijelo Polje
    } as never);
    await renderApp(<FarmsScreen />);
    expect(await screen.findByText(/od: Tvoja lokacija/)).toBeTruthy();
    const first = screen.getAllByRole('button')[0].props.accessibilityLabel as string;
    expect(first).toMatch(/^Stari voćnjak/);
  });

  it('opens the farm page on tap', async () => {
    await renderApp(<FarmsScreen />);
    await fireEvent.press(screen.getByLabelText(/^Zelena dolina/));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/farm/[id]', params: { id: 'f2' } });
  });
});

describe('farm page', () => {
  it('shows farm info, pickup details and products with sold-out marked', async () => {
    mockId = 'f5';
    await renderApp(<FarmScreen />);
    expect(screen.getByText('Mljekara Planina')).toBeTruthy();
    expect(screen.getByText(/Nikšić · \d+,\d km/)).toBeTruthy();
    expect(screen.getByText('Preuzimanje na farmi')).toBeTruthy();
    expect(screen.getByText('Pet–Ned 9–15')).toBeTruthy();
    expect(screen.getByText('Njeguški sir')).toBeTruthy();
    expect(screen.getByText('Kajmak')).toBeTruthy();
    expect(screen.getAllByText('Rasprodato')).toHaveLength(1);
  });

  it('shows not-found for an unknown farm', async () => {
    mockId = 'nope';
    await renderApp(<FarmScreen />);
    expect(screen.getByText('Farma nije pronađena')).toBeTruthy();
  });
});
