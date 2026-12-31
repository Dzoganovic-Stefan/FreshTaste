import { act, fireEvent, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import OrdersScreen from '@/app/orders';
import type { OrderRow } from '@/data/orders';
import { useStore } from '@/state/store';
import { buyer, fakeClient } from '@/test-supabase';
import { tapOf } from '@/test-tap';
import { renderApp } from '@/test-utils';

jest.mock('expo-router', () => {
  const { Text: T } = jest.requireActual('react-native');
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
    Redirect: ({ href }: { href: string }) => <T>{`REDIRECT ${href}`}</T>,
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

type Update = { payload: unknown; filters: [string, unknown][] };

/**
 * A small stand-in for the `orders` table that APPLIES the filters it is given, like the database:
 * an update `where id = X and status = pending` changes nothing when the status is not pending.
 * - `reads` counts reads; `readGates` holds the next reads open (first gate = first read), and what a
 *   held read answers is the table as it was when the read STARTED, like a slow real answer.
 * - `updateGate` holds the update open; `update` decides how it ends: 'ok', or 'lost' (no answer;
 *   `lostApplies` says whether the server did the write anyway).
 * - `down` makes every read fail.
 */
function ordersDb(rows: OrderRow[]) {
  const db = {
    rows,
    reads: 0,
    down: false,
    readGates: [] as (Promise<void> | null)[],
    updateGate: null as Promise<void> | null,
    update: 'ok' as 'ok' | 'lost',
    lostApplies: false,
    updates: [] as Update[],
  };
  const f = fakeClient();
  // a stateful stand-in with more methods than the plain fake: cast once, here
  f.from.mockImplementation(((table: string) => {
    let op: 'select' | 'update' = 'select';
    let payload: Record<string, unknown> = {};
    let single = false;
    const filters: [string, unknown][] = [];
    const q = {
      select: () => q,
      order: () => q,
      returns: () => q,
      maybeSingle: () => ((single = true), q),
      update: (p: Record<string, unknown>) => ((op = 'update'), (payload = p), q),
      eq: (k: string, v: unknown) => (filters.push([k, v]), q),
      then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => run().then(ok, fail),
    };
    const matching = () =>
      db.rows.filter((r) =>
        filters.every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v),
      );
    const run = async (): Promise<unknown> => {
      if (table !== 'orders') return { data: single ? null : [], error: null };
      if (op === 'update') {
        db.updates.push({ payload, filters: [...filters] });
        if (db.updateGate) await db.updateGate;
        const hit = matching();
        if (db.update === 'lost') {
          if (db.lostApplies) hit.forEach((r) => Object.assign(r, payload));
          return { data: null, error: { message: 'Failed to fetch', code: '' }, status: 0 };
        }
        hit.forEach((r) => Object.assign(r, payload));
        return { data: hit.map((r) => ({ ...r })), error: null };
      }
      db.reads += 1;
      const snapshot = matching().map((r) => ({ ...r })); // taken when the read starts
      const gate = db.readGates.shift();
      if (gate) await gate;
      if (db.down) return { data: null, error: { message: 'Failed to fetch' }, status: 0 };
      return single ? { data: snapshot[0] ?? null, error: null } : { data: snapshot, error: null };
    };
    return q;
  }) as never);
  return { ...f, db };
}

const hold = () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
};

const pressButton = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

const FARM_ANSWERED = 'Farma je već odgovorila na narudžbu, pa se više ne može otkazati ovdje.';

const tick = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function open(rows: OrderRow[]) {
  const h = ordersDb(rows);
  await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
  await screen.findAllByLabelText('Narudžba Pčelinjak Brdo');
  return h;
}

describe('Moje narudžbe: the cancel button', () => {
  it.each(['confirmed', 'ready', 'picked_up', 'cancelled'] as const)(
    'there is no button when the status is %s',
    async (s) => {
      await open([order({ status: s })]);
      expect(screen.queryByText('Otkaži narudžbu')).toBeNull();
      expect(screen.queryByText('Da, otkaži')).toBeNull();
    },
  );

  it('a pending order has the button, and nothing is sent by showing it', async () => {
    const h = await open([order()]);
    expect(screen.getByText('Čeka potvrdu farme')).toBeTruthy();
    expect(screen.getByText('Otkaži narudžbu')).toBeTruthy();
    expect(h.db.updates).toHaveLength(0);
  });

  it('it asks first: "Odustani" sends nothing and brings the button back', async () => {
    const h = await open([order()]);
    await pressButton('Otkaži narudžbu');
    expect(screen.getByText('Da, otkaži')).toBeTruthy();
    expect(screen.getByText('Odustani')).toBeTruthy();
    expect(screen.queryByText('Otkaži narudžbu')).toBeNull();
    expect(h.db.updates).toHaveLength(0);
    await pressButton('Odustani');
    expect(screen.queryByText('Da, otkaži')).toBeNull();
    expect(screen.getByText('Otkaži narudžbu')).toBeTruthy();
    expect(h.db.updates).toHaveLength(0);
    expect(h.db.rows[0].status).toBe('pending');
  });

  it('"Da, otkaži" writes only status = cancelled, only while pending, and shows "Otkazano"', async () => {
    const h = await open([order()]);
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(h.db.updates).toHaveLength(1);
    expect(h.db.updates[0].payload).toEqual({ status: 'cancelled' }); // no seller_note
    expect(h.db.updates[0].filters).toEqual([
      ['id', 'o1'],
      ['status', 'pending'],
    ]);
    expect(screen.queryByText('Čeka potvrdu farme')).toBeNull();
    expect(screen.queryByText('Otkaži narudžbu')).toBeNull();
    expect(screen.queryByText('Da, otkaži')).toBeNull();
    expect(screen.queryByText(FARM_ANSWERED)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a refresh that turns the order into "Potvrđeno" removes the open confirmation', async () => {
    const h = await open([order()]);
    await pressButton('Otkaži narudžbu');
    expect(screen.getByText('Da, otkaži')).toBeTruthy();
    h.db.rows[0].status = 'confirmed';
    await tick(30_500);
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
    expect(screen.queryByText('Da, otkaži')).toBeNull();
    expect(screen.queryByText('Otkaži narudžbu')).toBeNull();
  });
});

describe('Moje narudžbe: the farm answered before the cancel', () => {
  it('nothing is written, the list is reloaded and the buyer is told (only on that order)', async () => {
    const h = await open([order(), order({ id: 'o2', created_at: '2026-12-10T08:00:00Z' })]);
    h.db.rows[0].status = 'confirmed'; // the farm confirms o1 while the screen still says pending
    const o1 = screen.getAllByText('Otkaži narudžbu')[0];
    await fireEvent.press(o1);
    await pressButton('Da, otkaži');
    expect(await screen.findByText(FARM_ANSWERED)).toBeTruthy();
    expect(screen.getAllByText(FARM_ANSWERED)).toHaveLength(1);
    expect(h.db.rows[0].status).toBe('confirmed'); // the farm's status was not overwritten
    expect(h.db.updates).toHaveLength(1);
    expect(h.db.updates[0].payload).toEqual({ status: 'cancelled' });
    expect(screen.getByText('Potvrđeno')).toBeTruthy(); // the list was reloaded
    expect(screen.queryByText('Otkazano')).toBeNull();
    expect(screen.getAllByText('Otkaži narudžbu')).toHaveLength(1); // o2 keeps its button
  });

  it.each(['ready', 'picked_up'] as const)('also when the farm is already at %s', async (s) => {
    const h = await open([order()]);
    h.db.rows[0].status = s;
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(FARM_ANSWERED)).toBeTruthy();
  });

  it('the order is already cancelled: only the new status is shown, with no text about the farm', async () => {
    const h = await open([order()]);
    h.db.rows[0].status = 'cancelled'; // the farm refused it
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText(FARM_ANSWERED)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText('Da, otkaži')).toBeNull();
  });

  it('the list cannot be reloaded: the buyer is told it changed, and nothing is claimed about the farm', async () => {
    const h = await open([order()]);
    h.db.rows[0].status = 'confirmed';
    await pressButton('Otkaži narudžbu');
    h.db.down = true; // the update itself works; only the reload fails
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/listu nisam uspio da osvježim/)).toBeTruthy();
    expect(screen.queryByText(FARM_ANSWERED)).toBeNull();
    expect(screen.queryByText('Otkazano')).toBeNull();
  });
});

describe('Moje narudžbe: the answer to the cancel is lost', () => {
  it('the server did it: the order is read again, shows "Otkazano", and the write was sent once', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    h.db.lostApplies = true;
    const readsBefore = h.db.reads;
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(h.db.updates).toHaveLength(1);
    expect(h.db.reads).toBeGreaterThan(readsBefore); // it read before saying anything
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the server did not do it: told that it was not saved, still pending, retry is one tap', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/Otkazivanje nije sačuvano/)).toBeTruthy();
    expect(screen.getByText('Čeka potvrdu farme')).toBeTruthy();
    expect(screen.queryByText('Otkazano')).toBeNull();
    // the confirmation stays open and works once the connection is back
    h.db.update = 'ok';
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText(/Otkazivanje nije sačuvano/)).toBeNull();
  });

  it('the farm answered in the meantime: the read shows it, and the buyer is told', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    h.db.rows[0].status = 'confirmed';
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(FARM_ANSWERED)).toBeTruthy();
    expect(screen.getByText('Potvrđeno')).toBeTruthy();
  });

  it('the order cannot be read either: "we do not know", and no status is claimed', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    h.db.lostApplies = true; // it WAS cancelled, but the app cannot see it
    h.db.down = true;
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/Ne znamo da li je otkazivanje sačuvano/)).toBeTruthy();
    expect(screen.queryByText('Otkazano')).toBeNull();
    expect(screen.getByText('Čeka potvrdu farme')).toBeTruthy(); // as last read, not guessed
  });
});

describe('Moje narudžbe: a notice never outlives the status it was about', () => {
  it('"we do not know" is gone when the next refresh shows the order cancelled', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    h.db.lostApplies = true; // it WAS cancelled, but the app cannot see it yet
    h.db.down = true;
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/Ne znamo da li je otkazivanje sačuvano/)).toBeTruthy();
    h.db.down = false; // the connection is back; the 30 s refresh reads the truth
    await tick(30_500);
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/Ne znamo/)).toBeNull();
  });

  it('"not saved, try again" is gone when the write lands late and the refresh shows it', async () => {
    const h = await open([order()]);
    h.db.update = 'lost';
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/Otkazivanje nije sačuvano/)).toBeTruthy();
    h.db.rows[0].status = 'cancelled'; // the first request reached the server after all
    await tick(30_500);
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByText(/nije sačuvano/)).toBeNull();
  });

  it('"list not refreshed" gives way to the real answer once a refresh works', async () => {
    const h = await open([order()]);
    h.db.rows[0].status = 'confirmed';
    await pressButton('Otkaži narudžbu');
    h.db.down = true;
    await pressButton('Da, otkaži');
    expect(await screen.findByText(/listu nisam uspio da osvježim/)).toBeTruthy();
    h.db.down = false;
    await tick(30_500);
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
    expect(screen.getByText(FARM_ANSWERED)).toBeTruthy();
    expect(screen.queryByText(/listu nisam uspio/)).toBeNull();
  });
});

describe('Moje narudžbe: two quick taps', () => {
  it('"Da, otkaži" tapped twice in the same instant sends one write', async () => {
    const h = await open([order()]);
    await pressButton('Otkaži narudžbu');
    const held = hold();
    h.db.updateGate = held.gate;
    const tap = tapOf(screen.getByRole('button', { name: 'Da, otkaži' }));
    await act(async () => {
      tap();
      tap();
    });
    expect(h.db.updates).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Čuvam…' })).toBeTruthy(); // shows it is working
    await act(async () => held.release());
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(h.db.updates).toHaveLength(1);
  });

  it('a second tap after the first one finished does not write again', async () => {
    const h = await open([order()]);
    await pressButton('Otkaži narudžbu');
    const tap = tapOf(screen.getByRole('button', { name: 'Da, otkaži' }));
    await act(async () => tap());
    await screen.findByText('Otkazano');
    expect(screen.queryByText('Da, otkaži')).toBeNull();
    expect(h.db.updates).toHaveLength(1);
  });
});

describe('Moje narudžbe: a refresh never brings the old status back', () => {
  it('a 30 s refresh that started before the cancel and answers after it', async () => {
    const h = await open([order()]);
    const slow = hold();
    h.db.readGates.push(slow.gate); // the next read (the 30 s one) is slow
    await tick(30_500);
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    await act(async () => slow.release()); // its answer still says "pending"
    expect(screen.getByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText('Čeka potvrdu farme')).toBeNull();
  });

  it('a refresh that starts while the cancel is on its way', async () => {
    const h = await open([order()]);
    const held = hold();
    h.db.updateGate = held.gate;
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    const slow = hold();
    h.db.readGates.push(slow.gate);
    await tick(30_500); // the poll reads "pending" now, while the update is still held
    await act(async () => held.release());
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    await act(async () => slow.release());
    expect(screen.getByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText('Čeka potvrdu farme')).toBeNull();
  });

  it.each([
    ['the screen\u2019s own read is the slow one', [hold(), null]],
    ['the provider\u2019s first read is the slow one', [null, hold()]],
  ] as const)('opening the screen: %s', async (_name, gates) => {
    // Two reads start when the screen opens. One answers at once and shows the card; the other is
    // slow and carries the table as it was before the cancel.
    const h = ordersDb([order()]);
    h.db.readGates.push(...gates.map((g) => g?.gate ?? null));
    await renderApp(<OrdersScreen />, undefined, { client: h.client, ...buyer });
    await screen.findByLabelText('Narudžba Pčelinjak Brdo');
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    await act(async () => gates.forEach((g) => g?.release()));
    expect(screen.getByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText('Čeka potvrdu farme')).toBeNull();
  });
});

describe('Moje narudžbe: sample data (no Supabase keys)', () => {
  function Placer() {
    const { placeOrders } = useStore();
    return (
      <Pressable accessibilityRole="button" onPress={() => void placeOrders({ f1: '2026-12-15' })}>
        <Text>naruči</Text>
      </Pressable>
    );
  }

  it('the button cancels the order in memory', async () => {
    jest.useRealTimers();
    await renderApp(
      <>
        <Placer />
        <OrdersScreen />
      </>,
      [{ productId: 'p1', qty: 1 }],
    );
    await pressButton('naruči');
    expect(await screen.findByText('Čeka potvrdu farme')).toBeTruthy();
    await pressButton('Otkaži narudžbu');
    await pressButton('Da, otkaži');
    expect(await screen.findByText('Otkazano')).toBeTruthy();
    expect(screen.queryByText('Otkaži narudžbu')).toBeNull();
  });
});
