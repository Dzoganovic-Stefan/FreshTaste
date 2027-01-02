import { act, renderHook } from '@testing-library/react-native';

import type { FarmOrderRow } from '@/data/orders';
import { useFarmOrders } from '@/state/farm-orders';
import { sellerClient } from '@/test-seller';

const row: FarmOrderRow = {
  id: 'o1',
  farm_id: 'f1',
  buyer_name: 'Mila Kupac',
  buyer_email: 'mila@primjer.me',
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 950,
  created_at: '2026-12-10T09:00:00Z',
  request_id: 'r1',
  buyer_note: null,
  seller_note: null,
  order_items: [],
};

describe('useFarmOrders load', () => {
  it('resolves to true when the orders it read are shown', async () => {
    const { client } = sellerClient({ 'orders.select': { data: [row] } });
    const { result } = await renderHook(() => useFarmOrders(client, 'f1'));
    let loaded: boolean | undefined;
    await act(async () => {
      loaded = await result.current.load();
    });
    expect(loaded).toBe(true);
    expect(result.current.state.orders.map((o) => o.id)).toEqual(['o1']);
  });

  it('resolves to false when its answer is dropped because of a newer change', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { client } = sellerClient({
      'orders.select': async () => {
        await gate;
        return { data: [row] };
      },
    });
    const { result } = await renderHook(() => useFarmOrders(client, 'f1'));
    let loaded: boolean | undefined;
    await act(async () => {
      const pending = result.current.load();
      result.current.markChange(); // a change is sent while the read is in flight
      release();
      loaded = await pending;
    });
    expect(loaded).toBe(false);
    expect(result.current.state).toEqual({ status: 'loading', orders: [] });
  });
});
