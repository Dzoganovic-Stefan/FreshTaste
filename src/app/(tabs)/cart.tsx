import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCatalog } from '@/data/catalog-provider';
import { NOTE_MAX } from '@/data/types';
import { formatEur } from '@/lib/format';
import { formatPickupDate, nextPickupDates } from '@/lib/pickup';
import { useAuth } from '@/state/auth';
import { groupCart } from '@/state/cart-logic';
import { useStore } from '@/state/store';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { NavIcon } from '@/ui/nav-icon';
import { Squish } from '@/ui/squish';
import { TextField } from '@/ui/text-field';
import { Body, Heading } from '@/ui/text';

export default function CartScreen() {
  const { cart, dispatch, placeOrders } = useStore();
  const { catalog } = useCatalog();
  const groups = useMemo(() => groupCart(cart, catalog), [cart, catalog]);
  const [dates, setDates] = useState<Record<string, string | undefined>>({});
  // One optional message per farm. It is not part of the checkout key (see state/checkout.ts).
  const [notes, setNotes] = useState<Record<string, string | undefined>>({});
  const total = groups.reduce((s, g) => s + g.subtotalCents, 0);
  const missing = groups.filter((g) => !dates[g.farm.id]).length;
  const { client, user, profile, profileError, ready, reloadProfile } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const needsLogin = !!client && ready && !user; // Supabase is on, nobody signed in
  const isSeller = profile?.role === 'seller';

  if (groups.length === 0) {
    return (
      <SafeAreaView style={[styles.screen, styles.empty]}>
        <FarmIcon name="basket" size={64} />
        <Heading size={30}>Korpa je prazna</Heading>
        <Body muted>Dodaj proizvode sa farmi u blizini.</Body>
        <Button label="Pogledaj proizvode" onPress={() => router.navigate('/')} />
      </SafeAreaView>
    );
  }

  const order = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await placeOrders(dates, notes);
      setDates({});
      setNotes({});
      router.push('/orders');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Narudžba nije poslata. Pokušaj ponovo.');
    } finally {
      setBusy(false);
    }
  };

  const cta = busy
    ? { label: 'Šaljem narudžbu…', disabled: true, onPress: undefined }
    : client && !ready
      ? { label: 'Provjeravam prijavu…', disabled: true, onPress: undefined }
      : needsLogin
        ? {
            label: 'Prijavi se da naručiš',
            disabled: false,
            onPress: () => router.push({ pathname: '/login', params: { next: '/cart' } }),
          }
        : profileError
          ? { label: 'Učitaj profil', disabled: false, onPress: () => void reloadProfile() }
          : isSeller
            ? { label: 'Prodavci ne mogu naručivati', disabled: true, onPress: undefined }
            : missing > 0
              ? { label: 'Izaberi termin preuzimanja', disabled: true, onPress: undefined }
              : { label: 'Naruči', disabled: false, onPress: order };

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Heading size={30}>Korpa</Heading>
        <Body muted>
          {groups.length === 1
            ? 'Preuzimaš na jednoj farmi.'
            : `Preuzimaš na ${groups.length} farme, svaka dobija svoju narudžbu.`}
        </Body>

        {groups.map((g) => (
          <View key={g.farm.id} style={styles.group}>
            <Text style={styles.farmName}>{g.farm.name}</Text>
            {g.items.map((i) => (
              <View key={i.product.id} style={styles.line}>
                <View style={styles.lineInfo}>
                  <Text style={styles.itemName}>{i.product.name}</Text>
                  <Text style={styles.itemMeta}>
                    {formatEur(i.product.priceCents)} / {i.product.unit}
                  </Text>
                </View>
                <View style={styles.stepper}>
                  <Squish
                    accessibilityRole="button"
                    accessibilityLabel={`Manje: ${i.product.name}`}
                    onPress={() =>
                      dispatch({ type: 'setQty', productId: i.product.id, qty: i.qty - 1 })
                    }
                    style={styles.stepBtn}
                  >
                    <NavIcon name="minus" color={colors.ink} size={18} />
                  </Squish>
                  <Text style={styles.qty} accessibilityLabel={`Količina: ${i.qty}`}>
                    {i.qty}
                  </Text>
                  <Squish
                    accessibilityRole="button"
                    accessibilityLabel={`Više: ${i.product.name}`}
                    onPress={() => dispatch({ type: 'add', productId: i.product.id })}
                    style={styles.stepBtn}
                  >
                    <NavIcon name="plus" color={colors.ink} size={18} />
                  </Squish>
                </View>
                <Text style={styles.lineTotal}>{formatEur(i.lineCents)}</Text>
              </View>
            ))}

            <Text style={styles.pickLabel}>Preuzimanje · {g.farm.pickupAddress}</Text>
            <View style={styles.chips}>
              {nextPickupDates(g.farm.pickup, new Date()).map((d) => {
                const selected = dates[g.farm.id] === d;
                return (
                  <Squish
                    key={d}
                    accessibilityRole="button"
                    accessibilityLabel={`${g.farm.name}: ${formatPickupDate(d)}`}
                    accessibilityState={{ selected }}
                    onPress={() => setDates((s) => ({ ...s, [g.farm.id]: d }))}
                    style={[styles.chip, selected && styles.chipOn]}
                  >
                    <Text style={styles.chipText}>{formatPickupDate(d)}</Text>
                  </Squish>
                );
              })}
            </View>
            <Text style={styles.hours}>
              {g.farm.pickupHours} · ukupno {formatEur(g.subtotalCents)}
            </Text>
            <TextField
              label="Poruka farmi (nije obavezna)"
              accessibilityLabel={`Poruka farmi: ${g.farm.name}`}
              placeholder="Dolazimo između 10 i 13"
              value={notes[g.farm.id] ?? ''}
              onChangeText={(t) => setNotes((s) => ({ ...s, [g.farm.id]: t }))}
              maxLength={NOTE_MAX}
              limitHint
              editable={!busy}
            />
          </View>
        ))}

        <View style={styles.summary}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Ukupno</Text>
            <Text style={styles.total}>{formatEur(total)}</Text>
          </View>
          <Body muted style={styles.small}>
            Plaćaš gotovinom ili karticom pri preuzimanju.
          </Body>
          {isSeller && (
            <Body muted style={styles.small}>
              Tvoj nalog je prodavački: narudžbe za tvoju farmu vidiš u Nalogu, u „Narudžbe farme“.
              Za kupovinu napravi nalog kupca sa drugim emailom.
            </Body>
          )}
          {profileError && (
            <Body muted style={styles.small}>
              Ne mogu da učitam tvoj profil. Provjeri internet vezu i pokušaj ponovo.
            </Body>
          )}
          {needsLogin && (
            <Body muted style={styles.small}>
              Korpa ostaje sačuvana dok se prijavljuješ.
            </Body>
          )}
          {error && <Text style={styles.error}>{error}</Text>}
          <Body muted style={styles.small}>
            Farma vidi tvoje ime, email i poruku.
          </Body>
          <Button label={cta.label} disabled={cta.disabled} onPress={cta.onPress} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  empty: { alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  content: { padding: 20, gap: 14, paddingBottom: 120 },
  group: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 10,
    ...shadow.soft,
  },
  farmName: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineInfo: { flex: 1 },
  itemName: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.ink },
  itemMeta: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 12,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { fontFamily: fonts.bodyBlack, fontSize: 15, minWidth: 20, textAlign: 'center' },
  lineTotal: {
    fontFamily: fonts.bodyBlack,
    fontSize: 14,
    color: colors.ink,
    minWidth: 64,
    textAlign: 'right',
  },
  pickLabel: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    height: 40,
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.cream,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  chipOn: { backgroundColor: colors.mint, borderColor: colors.deepGreen },
  chipText: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  hours: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  summary: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 10,
    ...shadow.soft,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  totalLabel: { fontFamily: fonts.heading, fontSize: 22, color: colors.ink },
  total: { fontFamily: fonts.heading, fontSize: 30, color: colors.ink },
  small: { fontSize: 13 },
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
});
