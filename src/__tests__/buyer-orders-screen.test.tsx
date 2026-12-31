import { act, screen } from '@testing-library/react-native';

import OrdersScreen from '@/app/orders';
import type { OrderRow } from '@/data/orders';
import { buyer, fakeClient, seller } from '@/test-supabase';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    router: {
      push: jest.fn(),
      navigate: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: () => true,
    },
    useFocusEffect: (effect: () => void | (() => void)) =>
      jest.requireActual('@/test-focus').useFocusEffect(effect),
    Redirect: ({ href }: { href: string }) => <Text>{`REDIRECT ${href}`}</Text>,
  };
});

const order = (over: Partial<OrderRow> = {}): OrderRow => ({
  id: 'o1',
  farm_id: 'f1', // Pčelinjak Brdo in the sample catalog
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-10T09:00:00Z',
  request_id: 'r1',
  buyer_note: null,
  seller_note: null,
  order_items: [
    { id: 'i1', product_id: 'p1', name: 'Livadski med', unit: 'tegla', price_cents: 950, qty: 2 },
  ],
  ...over,
});

/** `orders` answers with whatever `db.rows` holds right now; `db.down` makes every read fail. */
function ordersClient(rows: OrderRow[]) {
  const db = { rows, down: false, reads: 0, gate: null as Promise<void> | null };
  const f = fakeClient();
  f.from.mockImplementation((table: string) => {
    const q = {
      select: () => q,
      order: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: null, error: null }),
      returns: async () => {
        if (table !== 'orders') return { data: [], error: null };
        db.reads += 1;
        if (db.gate) await db.gate; // a slow answer
        return db.down
          ? { data: null, error: { message: 'Failed to fetch' } }
          : { data: db.rows.map((r) => ({ ...r })), error: null };
      },
    };
    return q;
  });
  return { ...f, db };
}

const tick = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('Moje narudžbe: messages', () => {
  it('shows my message to the farm and the farm reply', async () => {
    const { client } = ordersClient([
      order({
        status: 'confirmed',
        buyer_note: 'Dolazimo između 10 i 13',
        seller_note: 'Čekamo vas',
      }),
    ]);
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    expect(await screen.findByLabelText('Tvoja poruka: Dolazimo između 10 i 13')).toBeTruthy();
    expect(screen.getByText('Tvoja poruka farmi')).toBeTruthy();
    expect(screen.getByLabelText('Odgovor farme: Čekamo vas')).toBeTruthy();
    expect(screen.getByText('Odgovor farme')).toBeTruthy();
    expect(screen.getByText('Potvrđeno')).toBeTruthy();
  });

  it('shows no empty boxes when there is no message and no reply', async () => {
    const { client } = ordersClient([order()]);
    await renderApp(<OrdersScreen />, undefined, { client, ...buyer });
    await screen.findByLabelText('Narudžba Pčelinjak Brdo');
    expect(screen.queryByText('Tvoja poruka farmi')).toBeNull();
    expect(screen.queryByText('Odgovor farme')).toBeNull();
  });
});

describe('Moje narudžbe: quiet refresh', () => {
  it('reads when the screen opens, then every 30 seconds, and shows the new status and reply', async () => {
    const h = ordersClient([order()]);
    await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
    expect(await screen.findByText('Čeka potvrdu farme')).toBeTruthy();
    const opened = h.db.reads;
    expect(opened).toBeGreaterThan(0);

    // the farm confirms and answers
    h.db.rows = [order({ status: 'confirmed', seller_note: 'Čekamo vas u petak' })];
    await tick(29_000);
    expect(h.db.reads).toBe(opened); // not yet
    expect(screen.getByText('Čeka potvrdu farme')).toBeTruthy();
    await tick(1_500);
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
    expect(screen.getByLabelText('Odgovor farme: Čekamo vas u petak')).toBeTruthy();

    // and again after the next 30 seconds
    h.db.rows = [order({ status: 'ready', seller_note: 'Čekamo vas u petak' })];
    await tick(30_500);
    expect(await screen.findByText('Spremno za preuzimanje')).toBeTruthy();
  });

  it('does not flicker: while a refresh is still waiting for its answer, the card and no loading text are shown', async () => {
    const h = ordersClient([order()]);
    await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
    await screen.findByLabelText('Narudžba Pčelinjak Brdo');
    let release!: () => void;
    h.db.gate = new Promise<void>((r) => (release = r));
    h.db.rows = [order({ status: 'confirmed' })];
    const reads = h.db.reads;
    await tick(30_500);
    expect(h.db.reads).toBe(reads + 1); // the refresh is running, its answer has not come
    expect(screen.queryByText('Učitavam narudžbe…')).toBeNull();
    expect(screen.getByLabelText('Narudžba Pčelinjak Brdo')).toBeTruthy();
    expect(screen.getByText('Čeka potvrdu farme')).toBeTruthy(); // still the old status, not blank

    await act(async () => release());
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
    expect(screen.queryByText('Učitavam narudžbe…')).toBeNull();
  });

  it('a failed refresh keeps what is shown, with no error text', async () => {
    const h = ordersClient([order({ buyer_note: 'Stižemo u 11' })]);
    await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
    await screen.findByLabelText('Narudžba Pčelinjak Brdo');
    h.db.down = true;
    await tick(30_500);
    expect(screen.getByLabelText('Narudžba Pčelinjak Brdo')).toBeTruthy();
    expect(screen.getByLabelText('Tvoja poruka: Stižemo u 11')).toBeTruthy();
    expect(screen.queryByText(/Ne mogu da učitam narudžbe/)).toBeNull();
    // and the next round works again
    h.db.down = false;
    h.db.rows = [order({ status: 'confirmed' })];
    await tick(30_500);
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
  });

  it('stops reading when the screen is closed', async () => {
    const h = ordersClient([order()]);
    const view = await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
    await screen.findByLabelText('Narudžba Pčelinjak Brdo');
    await view.unmount();
    const reads = h.db.reads;
    await tick(95_000);
    expect(h.db.reads).toBe(reads);
  });
});

describe('Moje narudžbe: who sees it', () => {
  it('a seller is sent to the orders of their farm and sees no buyer screen', async () => {
    const h = ordersClient([order()]);
    await renderApp(<OrdersScreen />, undefined, { client: h.client, ...seller });
    expect(await screen.findByText('REDIRECT /seller/orders')).toBeTruthy();
    expect(screen.queryByText('Moje narudžbe')).toBeNull();
  });

  it('while the role of a signed-in user is not known, nothing of the buyer screen flashes', async () => {
    const h = ordersClient([order()]);
    await renderApp(<OrdersScreen />, undefined, {
      client: h.client,
      user: buyer.user,
      profile: null,
    });
    expect(screen.queryByText('Moje narudžbe')).toBeNull();
    expect(screen.queryByText('Još nemaš narudžbi.')).toBeNull();
  });
});
