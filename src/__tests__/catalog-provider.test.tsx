import { render, screen, fireEvent } from '@testing-library/react-native';
import { Text } from 'react-native';

import { sampleCatalog, type Catalog } from '@/data/catalog';
import { CatalogProvider, useCatalog } from '@/data/catalog-provider';

function FarmCount() {
  return <Text>{`farme: ${useCatalog().catalog.farms.length}`}</Text>;
}

it('shows a loading state, then the children', async () => {
  let resolve!: (c: Catalog) => void;
  const load = jest.fn(() => new Promise<Catalog>((r) => (resolve = r)));
  await render(
    <CatalogProvider load={load}>
      <FarmCount />
    </CatalogProvider>,
  );
  expect(screen.getByText('Učitavam farme…')).toBeTruthy();
  resolve(sampleCatalog);
  expect(await screen.findByText(`farme: ${sampleCatalog.farms.length}`)).toBeTruthy();
});

it('shows an error with a retry button, and retries', async () => {
  const load = jest
    .fn<Promise<Catalog>, []>()
    .mockRejectedValueOnce(new Error('Failed to fetch'))
    .mockResolvedValueOnce(sampleCatalog);
  await render(
    <CatalogProvider load={load}>
      <FarmCount />
    </CatalogProvider>,
  );
  expect(await screen.findByText('Ne mogu da učitam farme')).toBeTruthy();
  expect(screen.queryByText(/farme: /)).toBeNull(); // never silently shows sample farms
  await fireEvent.press(screen.getByText('Pokušaj ponovo'));
  expect(await screen.findByText(`farme: ${sampleCatalog.farms.length}`)).toBeTruthy();
  expect(load).toHaveBeenCalledTimes(2);
});
