import { fireEvent, render, screen } from '@testing-library/react-native';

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

it('button calls onPress and respects disabled', async () => {
  const onPress = jest.fn();
  const { rerender } = await render(<Button label="Kupi" onPress={onPress} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Kupi' }));
  expect(onPress).toHaveBeenCalledTimes(1);
  await rerender(<Button label="Kupi" onPress={onPress} disabled />);
  await fireEvent.press(screen.getByRole('button', { name: 'Kupi' }));
  expect(onPress).toHaveBeenCalledTimes(1);
});
