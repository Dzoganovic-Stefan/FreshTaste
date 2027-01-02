import { Redirect } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { changeOrder, isFinished, NEXT_STATUS, sortFarmOrders } from '@/data/seller-orders';
import { NOTE_MAX, type FarmOrder, type OrderStatus, type OwnFarm } from '@/data/types';
import { formatEur } from '@/lib/format';
import { formatPickupDate } from '@/lib/pickup';
import { useAuth } from '@/state/auth';
import { useFarmOrders } from '@/state/farm-orders';
import { useSeller } from '@/state/seller';
import { useAutoRefresh } from '@/state/use-auto-refresh';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { SellerScreen } from '@/ui/seller-screen';
import { Squish } from '@/ui/squish';
import { Tag } from '@/ui/tag';
import { TextField } from '@/ui/text-field';
import { Body } from '@/ui/text';

/** The farm's wording: a pending order is a NEW order for the farm, not "waiting for the farm". */
export const farmStatusLabel: Record<OrderStatus, { label: string; color: string }> = {
  pending: { label: 'Nova narudžba', color: colors.sunny },
  confirmed: { label: 'Potvrđeno', color: colors.leaf },
  ready: { label: 'Spremno', color: colors.sky },
  picked_up: { label: 'Preuzeto', color: colors.mint },
  cancelled: { label: 'Otkazano', color: colors.bubblegum },
};

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  confirmed: 'Potvrdi',
  ready: 'Spremno',
  picked_up: 'Preuzeto',
};

const STALE_TEXT =
  'Narudžba se u međuvremenu promijenila (možda ju je kupac otkazao). Osvježio sam listu: pogledaj novi status.';
const STALE_NOT_RELOADED =
  'Narudžba se u međuvremenu promijenila (možda ju je kupac otkazao), ali listu nisam uspio da osvježim. Provjeri vezu i pokušaj ponovo.';

export default function FarmOrdersScreen() {
  const { state, reload } = useSeller();
  if (state.status === 'loading') {
    return (
      <SellerScreen title="Narudžbe farme">
        <Body muted>Učitavam…</Body>
      </SellerScreen>
    );
  }
  if (state.status === 'error') {
    return (
      <SellerScreen title="Narudžbe farme">
        <Body muted>Ne mogu da učitam farmu. Provjeri vezu i pokušaj ponovo.</Body>
        <Button label="Pokušaj ponovo" onPress={() => void reload()} />
      </SellerScreen>
    );
  }
  // Orders belong to a farm: a seller without a farm makes it first.
  if (!state.farm) return <Redirect href="/seller/farm" />;
  return <FarmOrders farm={state.farm} />;
}

function FarmOrders({ farm }: { farm: OwnFarm }) {
  const { client } = useAuth();
  const { state, load, replace, markChange } = useFarmOrders(client, farm.id);
  useAutoRefresh(load);

  // What the seller is typing, per order. A refresh never overwrites it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [refusing, setRefusing] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'error' | 'info'; text: string } | null>(null);
  const lock = useRef(false); // one change at a time; a second tap is answered, not lost

  const noteOf = (o: FarmOrder) => drafts[o.id] ?? o.sellerNote ?? '';

  const act = async (o: FarmOrder, status: OrderStatus) => {
    if (!client || lock.current) return;
    lock.current = true;
    setBusyId(o.id);
    setNotice(null);
    markChange(); // polls that are already running must not overwrite the result
    try {
      const res = await changeOrder(client, o, { status, note: noteOf(o) });
      if (res === 'stale') {
        setRefusing(null); // the question was about the order as it was
        const reloaded = await load();
        setNotice({ kind: 'info', text: reloaded ? STALE_TEXT : STALE_NOT_RELOADED });
      } else {
        replace(res);
        setRefusing(null);
        setDrafts((d) => {
          const rest = { ...d };
          delete rest[o.id];
          return rest;
        });
      }
    } catch (e) {
      setNotice({
        kind: 'error',
        text: e instanceof Error ? e.message : 'Promjena nije sačuvana. Pokušaj ponovo.',
      });
      void load(); // show what the server really holds
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  };

  const orders = sortFarmOrders(state.orders);
  const busy = busyId !== null;

  return (
    <SellerScreen title="Narudžbe farme">
      {notice && (
        <Text
          style={notice.kind === 'error' ? styles.error : styles.info}
          accessibilityRole="alert"
        >
          {notice.text}
        </Text>
      )}
      {state.status === 'loading' && <Body muted>Učitavam narudžbe…</Body>}
      {state.status === 'error' && orders.length === 0 && (
        <>
          <Body muted>Ne mogu da učitam narudžbe. Provjeri vezu i pokušaj ponovo.</Body>
          <Button label="Pokušaj ponovo" onPress={() => void load()} />
        </>
      )}
      {state.status === 'ready' && orders.length === 0 && (
        <Body muted>Još nema narudžbi za tvoju farmu.</Body>
      )}
      {orders.map((o) => {
        const s = farmStatusLabel[o.status];
        const done = isFinished(o.status);
        const next = NEXT_STATUS[o.status];
        const here = busyId === o.id;
        const note = noteOf(o);
        const noteChanged = note.trim() !== (o.sellerNote ?? '');
        // only a new order can be refused: a refresh that moves it on takes the question away
        const asking = refusing === o.id && o.status === 'pending';
        return (
          <View key={o.id} style={styles.card} accessibilityLabel={`Narudžba ${o.buyerName}`}>
            <View style={styles.row}>
              <Text style={styles.name}>{o.buyerName}</Text>
              <Tag label={s.label} color={s.color} />
            </View>
            {o.buyerEmail ? (
              <Squish
                accessibilityRole="link"
                accessibilityLabel={`Email kupca: ${o.buyerEmail}`}
                onPress={() => void Linking.openURL(`mailto:${o.buyerEmail}`)}
                style={styles.mail}
              >
                <Text style={styles.mailText}>{o.buyerEmail}</Text>
              </Squish>
            ) : null}
            {o.lines.map((l) => (
              <View key={l.productId} style={styles.row}>
                <Body style={styles.flex}>
                  {l.qty} × {l.name}
                </Body>
                <Body>{formatEur(l.qty * l.priceCents)}</Body>
              </View>
            ))}
            <View style={[styles.row, styles.divider]}>
              <Text style={styles.total}>Ukupno {formatEur(o.totalCents)}</Text>
              <Text style={styles.pickup}>Preuzimanje {formatPickupDate(o.pickupDate)}</Text>
            </View>
            {o.buyerNote ? (
              <View style={styles.quote} accessibilityLabel={`Poruka kupca: ${o.buyerNote}`}>
                <Text style={styles.quoteLabel}>Poruka kupca</Text>
                <Text style={styles.quoteText}>{o.buyerNote}</Text>
              </View>
            ) : null}

            {done ? (
              o.sellerNote ? (
                <View style={styles.quote} accessibilityLabel={`Tvoja poruka: ${o.sellerNote}`}>
                  <Text style={styles.quoteLabel}>Tvoja poruka kupcu</Text>
                  <Text style={styles.quoteText}>{o.sellerNote}</Text>
                </View>
              ) : null
            ) : (
              <>
                <TextField
                  label="Poruka kupcu (nije obavezna)"
                  accessibilityLabel={`Poruka kupcu: ${o.buyerName}`}
                  value={note}
                  onChangeText={(t) => setDrafts((d) => ({ ...d, [o.id]: t }))}
                  maxLength={NOTE_MAX}
                  multiline
                  editable={!busy}
                  style={styles.noteInput}
                />
                {asking ? (
                  <View style={styles.actions}>
                    <View style={styles.flex}>
                      <Button
                        label={here ? 'Čuvam…' : 'Da, odbij'}
                        variant="dark"
                        disabled={busy}
                        onPress={() => void act(o, 'cancelled')}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Button
                        label="Odustani"
                        variant="light"
                        disabled={busy}
                        onPress={() => setRefusing(null)}
                      />
                    </View>
                  </View>
                ) : (
                  <View style={styles.actions}>
                    {next && (
                      <View style={styles.flex}>
                        <Button
                          label={here ? 'Čuvam…' : (ACTION_LABEL[next] ?? next)}
                          disabled={busy}
                          onPress={() => void act(o, next)}
                        />
                      </View>
                    )}
                    {o.status === 'pending' && (
                      <View style={styles.flex}>
                        <Button
                          label="Odbij"
                          variant="light"
                          disabled={busy}
                          onPress={() => setRefusing(o.id)}
                        />
                      </View>
                    )}
                  </View>
                )}
                {noteChanged && !asking && (
                  <Button
                    label={here ? 'Čuvam…' : 'Sačuvaj poruku'}
                    variant="light"
                    disabled={busy}
                    onPress={() => void act(o, o.status)}
                  />
                )}
              </>
            )}
          </View>
        );
      })}
    </SellerScreen>
  );
}

const styles = StyleSheet.create({
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
  info: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.deepGreen },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 10,
    ...shadow.soft,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
  name: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink, flexShrink: 1 },
  mail: { alignSelf: 'flex-start' },
  mailText: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.deepGreen },
  divider: { borderTopWidth: 1, borderTopColor: colors.photo, paddingTop: 8 },
  total: { fontFamily: fonts.bodyBlack, fontSize: 15, color: colors.ink },
  pickup: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  quote: { backgroundColor: colors.cream, borderRadius: radii.button, padding: 12, gap: 2 },
  quoteLabel: { fontFamily: fonts.bodyBlack, fontSize: 12, color: colors.muted },
  quoteText: { fontFamily: fonts.body, fontSize: 15, color: colors.ink },
  noteInput: { height: undefined, minHeight: 52, paddingVertical: 12, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', gap: 10 },
});
