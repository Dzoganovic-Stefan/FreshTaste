import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import FarmOrdersScreen from '@/app/seller/orders';
import type { FarmRow } from '@/data/mappers';
import type { FarmOrderRow } from '@/data/orders';
import { AuthProvider } from '@/state/auth';
import { SellerProvider } from '@/state/seller';
import { SellerGate } from '@/ui/seller-gate';
import { lost, refused, sellerClient, type Call } from '@/test-seller';
import { tapOf } from '@/test-tap';
import { seller } from '@/test-supabase';

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
    useLocalSearchParams: jest.fn(() => ({})),
    useFocusEffect: (effect: () => void | (() => void)) =>
      jest.requireActual('@/test-focus').useFocusEffect(effect),
    Redirect: ({ href }: { href: string }) => <Text>{`REDIRECT ${href}`}</Text>,
  };
});

const FARM = '11111111-1111-4111-8111-111111111111';
const farmRow: FarmRow = {
  id: FARM,
  name: 'Pčelinjak Brdo',
  town: 'Danilovgrad',
  lat: 42.553,
  lng: 19.105,
  logo_url: null,
  cover_url: null,
  description: '',
  pickup_address: 'Brdo bb',
  pickup_hours: 'Sub 9–13',
  pickup_days: [6],
  pickup_from_hour: 9,
  pickup_to_hour: 13,
  approved: true,
};

const order = (id: string, over: Partial<FarmOrderRow> = {}): FarmOrderRow => ({
  id,
  farm_id: FARM,
  buyer_name: 'Mila Kupac',
  buyer_email: 'mila@primjer.me',
  pickup_date: '2026-12-11',
  status: 'pending',
  total_cents: 1900,
  created_at: '2026-12-10T09:00:00Z',
  request_id: `r-${id}`,
  buyer_note: 'Dolazimo između 10 i 13',
  seller_note: null,
  order_items: [
    {
      id: `${id}-i1`,
      product_id: 'p1',
      name: 'Livadski med',
      unit: 'tegla',
      price_cents: 950,
      qty: 2,
    },
  ],
  ...over,
});

/** A small orders table that answers like the database: reads, and conditional updates. */
function ordersDb(initial: FarmOrderRow[]) {
  const rows = initial.map((r) => ({ ...r }));
  const control = {
    down: false, // every read fails
    gate: null as Promise<void> | null, // holds an update open
    loseAnswer: false, // the update is applied, but its answer never arrives
    refuse: false, // the update is refused (HTTP 403)
    onStale: null as (() => void) | null, // runs when an update matched no row
    changes: [] as Call[],
  };
  const filter = (c: Call, key: string) => c.filters.find(([k]) => k === key)?.[1];
  const made = sellerClient({
    'farms.select': { data: farmRow },
    'products.select': { data: [] },
    'orders.select': (c) => {
      if (control.down) return lost;
      const id = filter(c, 'id');
      return id
        ? { data: rows.find((r) => r.id === id) ?? null }
        : { data: rows.map((r) => ({ ...r })) };
    },
    'orders.update': async (c) => {
      control.changes.push(c);
      if (control.gate) await control.gate;
      if (control.refuse) return refused('42501', 403);
      const row = rows.find((r) => r.id === filter(c, 'id') && r.status === filter(c, 'status'));
      if (!row) {
        control.onStale?.();
        return { data: [] }; // "where status = shown" matched nothing
      }
      Object.assign(row, c.payload);
      return control.loseAnswer ? lost : { data: [{ ...row }] };
    },
  });
  return { ...made, rows, control };
}

const renderOrders = (client: ReturnType<typeof sellerClient>['client']) =>
  render(
    <AuthProvider client={client} initial={{ user: seller.user, profile: seller.profile }}>
      <SellerGate>
        <SellerProvider>
          <FarmOrdersScreen />
        </SellerProvider>
      </SellerGate>
    </AuthProvider>,
  );

const press = (name: string | RegExp) => fireEvent.press(screen.getByRole('button', { name }));
const reply = (buyer: string, text: string) =>
  fireEvent.changeText(screen.getByLabelText(`Poruka kupcu: ${buyer}`), text);
const updates = (calls: Call[]) => calls.filter((c) => c.table === 'orders' && c.op === 'update');

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
});

describe('Narudžbe farme', () => {
  it('shows buyer name and email, what was ordered, the total, the pickup day, the message and the status', async () => {
    const { client } = ordersDb([order('o1')]);
    await renderOrders(client);
    const card = await screen.findByLabelText('Narudžba Mila Kupac');
    expect(card).toBeTruthy();
    expect(screen.getByText('Mila Kupac')).toBeTruthy();
    expect(screen.getByText('mila@primjer.me')).toBeTruthy();
    expect(screen.getByText(/2 × Livadski med/)).toBeTruthy();
    expect(screen.getByText(/Ukupno 19,00\s€/)).toBeTruthy();
    expect(screen.getByText('Preuzimanje pet 11.12.')).toBeTruthy();
    expect(screen.getByText('Dolazimo između 10 i 13')).toBeTruthy();
    expect(screen.getByText('Nova narudžba')).toBeTruthy();
  });

  it('opens the mail app when the email is tapped', async () => {
    const { client } = ordersDb([order('o1')]);
    await renderOrders(client);
    await fireEvent.press(await screen.findByLabelText('Email kupca: mila@primjer.me'));
    expect(Linking.openURL).toHaveBeenCalledWith('mailto:mila@primjer.me');
  });

  it('says so when there are no orders', async () => {
    const { client } = ordersDb([]);
    await renderOrders(client);
    expect(await screen.findByText('Još nema narudžbi za tvoju farmu.')).toBeTruthy();
  });

  it('lists new orders first and finished ones at the bottom', async () => {
    const { client } = ordersDb([
      order('done', { buyer_name: 'Završena', status: 'picked_up' }),
      order('new', { buyer_name: 'Nova' }),
      order('mid', { buyer_name: 'Potvrđena', status: 'confirmed' }),
    ]);
    await renderOrders(client);
    await screen.findByLabelText('Narudžba Nova');
    const names = screen.getAllByLabelText(/^Narudžba /).map((n) => n.props.accessibilityLabel);
    expect(names).toEqual(['Narudžba Nova', 'Narudžba Potvrđena', 'Narudžba Završena']);
  });

  it('a seller without a farm is sent to make one', async () => {
    const { client } = sellerClient();
    await renderOrders(client);
    expect(await screen.findByText('REDIRECT /seller/farm')).toBeTruthy();
  });

  describe('status changes', () => {
    it('confirms with a reply: one conditional update, then the new status and the next button', async () => {
      const { client, calls } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      await reply('Mila Kupac', 'Čekamo vas u petak');
      await press('Potvrdi');
      await waitFor(() => expect(screen.getByText('Potvrđeno')).toBeTruthy());
      expect(updates(calls)).toHaveLength(1);
      expect(updates(calls)[0].payload).toEqual({
        status: 'confirmed',
        seller_note: 'Čekamo vas u petak',
      });
      expect(updates(calls)[0].filters).toEqual([
        ['id', 'o1'],
        ['status', 'pending'],
      ]);
      expect(screen.getByRole('button', { name: 'Spremno' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Potvrdi' })).toBeNull();
      expect(screen.getByLabelText('Poruka kupcu: Mila Kupac').props.value).toBe(
        'Čekamo vas u petak',
      );
    });

    it('goes on to Spremno and Preuzeto, and then the order is finished: no buttons, reply stays visible', async () => {
      const { client, rows } = ordersDb([order('o1', { status: 'confirmed', seller_note: 'Ok' })]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      await press('Spremno');
      await waitFor(() => expect(rows[0].status).toBe('ready'));
      await press('Preuzeto');
      await waitFor(() => expect(screen.getAllByText('Preuzeto').length).toBeGreaterThan(0));
      expect(rows[0].status).toBe('picked_up');
      expect(screen.queryByRole('button', { name: 'Preuzeto' })).toBeNull();
      expect(screen.queryByLabelText('Poruka kupcu: Mila Kupac')).toBeNull(); // no longer editable
      expect(screen.getByLabelText('Tvoja poruka: Ok')).toBeTruthy();
    });

    it('asks before refusing: "Odbij" alone sends nothing, "Odustani" backs out, "Da, odbij" refuses', async () => {
      const { client, calls, rows } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      await press('Odbij');
      expect(updates(calls)).toHaveLength(0);
      await press('Odustani');
      expect(updates(calls)).toHaveLength(0);
      expect(screen.getByRole('button', { name: 'Potvrdi' })).toBeTruthy();
      await press('Odbij');
      await press('Da, odbij');
      await waitFor(() => expect(rows[0].status).toBe('cancelled'));
      expect(await screen.findByText('Otkazano')).toBeTruthy();
      expect(updates(calls)).toHaveLength(1);
    });

    it('the reply can be edited without changing the status, until the order is finished', async () => {
      const { client, calls } = ordersDb([
        order('o1', { status: 'confirmed', seller_note: 'Staro' }),
      ]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      expect(screen.queryByRole('button', { name: 'Sačuvaj poruku' })).toBeNull(); // nothing changed yet
      await reply('Mila Kupac', 'Novo');
      await press('Sačuvaj poruku');
      await waitFor(() => expect(updates(calls)).toHaveLength(1));
      expect(updates(calls)[0].payload).toEqual({ status: 'confirmed', seller_note: 'Novo' });
      expect(updates(calls)[0].filters).toContainEqual(['status', 'confirmed']);
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Sačuvaj poruku' })).toBeNull(),
      );
    });
  });

  describe('when the order changed meanwhile', () => {
    it('the buyer cancelled: nothing is written, the list is reloaded and the seller is told', async () => {
      const { client, rows } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      rows[0].status = 'cancelled'; // the buyer cancelled; the screen still shows "Nova narudžba"
      await press('Potvrdi');
      expect(await screen.findByText(/Narudžba se u međuvremenu promijenila/)).toBeTruthy();
      expect(rows[0].status).toBe('cancelled'); // not overwritten
      expect(await screen.findByText('Otkazano')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Potvrdi' })).toBeNull();
    });

    it('the buyer cancelled and the reload fails too: the seller is not told the list was refreshed', async () => {
      const { client, rows, control } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      rows[0].status = 'cancelled';
      control.onStale = () => (control.down = true); // the connection drops right after
      await press('Potvrdi');
      expect(await screen.findByText(/listu nisam uspio da osvježim/)).toBeTruthy();
      expect(screen.queryByText(/Osvježio sam listu/)).toBeNull();
      expect(rows[0].status).toBe('cancelled'); // nothing was written
      expect(screen.getByLabelText('Narudžba Mila Kupac')).toBeTruthy(); // the list is still shown
    });

    const question = () => screen.queryByRole('button', { name: 'Da, odbij' });

    it('closes the "Da, odbij" question when the order turns out to be changed', async () => {
      const { client, rows, control } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      await press('Odbij');
      rows[0].status = 'confirmed'; // confirmed elsewhere; the screen still shows "Nova narudžba"
      await press('Da, odbij');
      expect(await screen.findByText(/Narudžba se u međuvremenu promijenila/)).toBeTruthy();
      expect(await screen.findByText('Potvrđeno')).toBeTruthy();
      expect(question()).toBeNull();
      expect(screen.getByRole('button', { name: 'Spremno' })).toBeTruthy();
      expect(control.changes).toHaveLength(1);
      expect(rows[0].status).toBe('confirmed'); // not refused
    });

    it('closes the question also when the list cannot be reloaded', async () => {
      const { client, rows, control } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      await press('Odbij');
      rows[0].status = 'cancelled';
      control.onStale = () => (control.down = true);
      await press('Da, odbij');
      expect(await screen.findByText(/listu nisam uspio da osvježim/)).toBeTruthy();
      expect(question()).toBeNull();
      expect(screen.getByRole('button', { name: 'Odbij' })).toBeTruthy();
    });

    it('a lost answer: the order is read again and, if it holds the change, it counts as saved', async () => {
      const { client, rows, control, calls } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      control.loseAnswer = true; // the write goes through, the answer does not come back
      const readsBefore = calls.filter((c) => c.op === 'select' && c.single).length;
      await press('Potvrdi');
      await waitFor(() => expect(screen.getByText('Potvrđeno')).toBeTruthy());
      expect(control.changes).toHaveLength(1); // sent once, never again
      expect(rows[0].status).toBe('confirmed');
      // it really took the read-again path: one read of that single order
      const single = calls.filter((c) => c.op === 'select' && c.single);
      expect(single).toHaveLength(readsBefore + 1);
      expect(single[single.length - 1].filters).toEqual([['id', 'o1']]);
      expect(screen.queryByRole('alert')).toBeNull(); // no error shown: it is saved
    });
  });

  describe('one change at a time', () => {
    it('shows "Čuvam…" and blocks every button while a change is saving; two taps send one request', async () => {
      const { client, control, rows } = ordersDb([order('o1')]);
      let release!: () => void;
      control.gate = new Promise<void>((r) => (release = r));
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      const confirm = tapOf(screen.getByRole('button', { name: 'Potvrdi' }));
      await act(async () => {
        confirm();
        confirm(); // the second tap arrives before any re-render
      });
      expect(control.changes).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Čuvam…' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Odbij' }).props.accessibilityState.disabled).toBe(
        true,
      );

      release();
      await waitFor(() => expect(rows[0].status).toBe('confirmed'));
      await waitFor(() => expect(screen.queryByRole('button', { name: 'Čuvam…' })).toBeNull());
      expect(control.changes).toHaveLength(1);
    });
  });

  describe('refusals and failures', () => {
    it('shows the message of a refused change and reloads what the server holds', async () => {
      const { client, rows, control } = ordersDb([order('o1')]);
      await renderOrders(client);
      await screen.findByLabelText('Narudžba Mila Kupac');
      control.refuse = true;
      await press('Potvrdi');
      expect(await screen.findByText('Nemaš pravo da mijenjaš ovu narudžbu.')).toBeTruthy();
      expect(rows[0].status).toBe('pending');
      expect(screen.getByRole('button', { name: 'Potvrdi' })).toBeTruthy();
    });
  });
});

describe('refreshing in the background', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const tick = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

  it('reads again every 30 seconds and shows a new order without a loading state', async () => {
    const { client, rows, calls } = ordersDb([order('o1')]);
    await renderOrders(client);
    await screen.findByLabelText('Narudžba Mila Kupac');
    const reads = () => calls.filter((c) => c.table === 'orders' && c.op === 'select').length;
    const before = reads();

    rows.push(order('o2', { buyer_name: 'Nikola Novi', created_at: '2026-12-10T10:00:00Z' }));
    await tick(29_000);
    expect(reads()).toBe(before); // not yet
    await tick(1_500);
    expect(await screen.findByLabelText('Narudžba Nikola Novi')).toBeTruthy();
    expect(screen.queryByText('Učitavam narudžbe…')).toBeNull();
    expect(screen.getByLabelText('Narudžba Mila Kupac')).toBeTruthy(); // the old one never went away
  });

  it('a failed read keeps the list on the screen', async () => {
    const { client, control } = ordersDb([order('o1')]);
    await renderOrders(client);
    await screen.findByLabelText('Narudžba Mila Kupac');
    control.down = true;
    await tick(30_500);
    expect(screen.getByLabelText('Narudžba Mila Kupac')).toBeTruthy();
    expect(screen.queryByText(/Ne mogu da učitam narudžbe/)).toBeNull();
    control.down = false;
  });

  it('takes the open "Da, odbij" question away when the order is no longer new', async () => {
    const { client, rows } = ordersDb([order('o1')]);
    await renderOrders(client);
    await screen.findByLabelText('Narudžba Mila Kupac');
    await press('Odbij');
    expect(screen.getByRole('button', { name: 'Da, odbij' })).toBeTruthy();
    rows[0].status = 'confirmed';
    await tick(30_500);
    expect(await screen.findByText('Potvrđeno')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Da, odbij' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Spremno' })).toBeTruthy();
  });

  it('never overwrites what the seller is typing', async () => {
    const { client, rows } = ordersDb([order('o1')]);
    await renderOrders(client);
    await screen.findByLabelText('Narudžba Mila Kupac');
    await reply('Mila Kupac', 'Pola napisane poruke');
    rows[0].seller_note = 'nešto sa servera';
    await tick(30_500);
    expect(screen.getByLabelText('Poruka kupcu: Mila Kupac').props.value).toBe(
      'Pola napisane poruke',
    );
  });

  it('stops reading when the screen is left', async () => {
    const { client, calls } = ordersDb([order('o1')]);
    const view = await renderOrders(client);
    await screen.findByLabelText('Narudžba Mila Kupac');
    await view.unmount();
    const before = calls.filter((c) => c.table === 'orders').length;
    await tick(95_000);
    expect(calls.filter((c) => c.table === 'orders').length).toBe(before);
  });
});
