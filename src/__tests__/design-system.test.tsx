import { fireEvent, render, screen, within } from '@testing-library/react-native';

import StyleguideScreen from '@/app/styleguide';
import { categories } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { farmIconNames } from '@/ui/farm-icon';
import { ProductCard } from '@/ui/product-card';

it('styleguide shows all six categories and every farm icon', async () => {
  await render(<StyleguideScreen />);
  for (const c of categories) expect(screen.getByLabelText(c.label)).toBeTruthy();
  for (const n of farmIconNames)
    expect(screen.getAllByTestId(`farm-icon-${n}`).length).toBeGreaterThan(0);
});

it('product card shows name, farm with distance, and price in EUR', async () => {
  await render(<ProductCard name="Med" farmName="Pčelinjak" distanceKm={3} priceCents={950} />);
  expect(screen.getByText('Med')).toBeTruthy();
  expect(screen.getByText('Pčelinjak · 3,0 km')).toBeTruthy();
  expect(screen.getByText(/9,50\s€/)).toBeTruthy();
  expect(screen.getByText('Fotografija')).toBeTruthy();
});

describe('product card buttons', () => {
  const card = (over: Partial<React.ComponentProps<typeof ProductCard>> = {}) => (
    <ProductCard
      name="Med"
      farmName="Pčelinjak"
      distanceKm={3}
      priceCents={950}
      onPress={over.onPress}
      onAdd={over.onAdd}
      soldOut={over.soldOut}
    />
  );

  it('the "+" button is NOT inside the card button (no button in a button)', async () => {
    await render(card({ onPress: jest.fn(), onAdd: jest.fn() }));
    const cardButton = screen.getByRole('button', { name: 'Med, Pčelinjak' });
    expect(within(cardButton).queryByRole('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Dodaj u korpu: Med' })).toBeTruthy();
  });

  it('"+" adds to the cart and does not open the product; the card opens the product only', async () => {
    const onPress = jest.fn();
    const onAdd = jest.fn();
    await render(card({ onPress, onAdd }));
    await fireEvent.press(screen.getByRole('button', { name: 'Dodaj u korpu: Med' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Med, Pčelinjak' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('a sold-out product has no "+"', async () => {
    await render(card({ onAdd: jest.fn(), soldOut: true }));
    expect(screen.queryByRole('button', { name: 'Dodaj u korpu: Med' })).toBeNull();
    expect(screen.getByText('Rasprodato')).toBeTruthy();
  });
});

it('button calls onPress and respects disabled', async () => {
  const onPress = jest.fn();
  const { rerender } = await render(<Button label="Kupi" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Kupi' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  await rerender(<Button label="Kupi" onPress={onPress} disabled />);
  await fireEvent.press(screen.getByRole('button', { name: 'Kupi' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
