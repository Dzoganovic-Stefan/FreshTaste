import { render, screen } from '@testing-library/react-native';

import HomeScreen from '@/app/index';

it('shows the app name', async () => {
  await render(<HomeScreen />);
  expect(screen.getByText('FreshTaste')).toBeTruthy();
});
