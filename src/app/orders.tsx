import { Redirect, router } from 'expo-router';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCatalog } from '@/data/catalog-provider';
import type { OrderStatus } from '@/data/types';
import { formatEur } from '@/lib/format';
import { formatPickupDate } from '@/lib/pickup';
import { useAuth } from '@/state/auth';
import { useStore } from '@/state/store';
import { useAutoRefresh } from '@/state/use-auto-refresh';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { IconButton } from '@/ui/icon-button';
import { Tag } from '@/ui/tag';
import { Body, Heading } from '@/ui/text';

export const statusLabel: Record<OrderStatus, { label: string; color: string }> = {
  pending: { label: 'Čeka potvrdu farme', color: colors.sunny },
  confirmed: { label: 'Potvrđeno', color: colors.leaf },
  ready: { label: 'Spremno za preuzimanje', color: colors.sky },
  picked_up: { label: 'Preuzeto', color: colors.mint },
  cancelled: { label: 'Otkazano', color: colors.bubblegum },
};

export default function OrdersScreen() {
  const { orders, ordersStatus, refreshOrders, syncOrders } = useStore();
  const { client, user, profile, profileError, ready, reloadProfile } = useAuth();
  const { catalog } = useCatalog();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const isSeller = profile?.role === 'seller';
  // Statuses and replies refresh quietly when the screen opens and every 30 s while it is open.
  useAutoRefresh(syncOrders, !isSeller);

  // A signed-in user's role decides which screen this is, so wait for it: no flash of the buyer screen.
  if (client && user && !profile) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          {profileError ? (
            <>
              <Body muted>Ne mogu da učitam tvoj profil. Provjeri vezu i pokušaj ponovo.</Body>
              <Button label="Učitaj profil" onPress={() => void reloadProfile()} />
            </>
          ) : (
            <Body muted>Učitavam…</Body>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }
  // A seller's orders are the orders OF THEIR FARM.
  if (isSeller) return <Redirect href="/seller/orders" />;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          ordersStatus === 'idle' ? undefined : (
            <RefreshControl refreshing={ordersStatus === 'loading'} onRefresh={refreshOrders} />
          )
        }
      >
        <View style={styles.head}>
          <IconButton icon="back" label="Nazad" onPress={back} />
          <Heading size={30}>Moje narudžbe</Heading>
        </View>
        {client && ready && !user && (
          <>
            <Body muted>Prijavi se da vidiš svoje narudžbe.</Body>
            <Button
              label="Prijavi se"
              onPress={() => router.push({ pathname: '/login', params: { next: '/orders' } })}
            />
          </>
        )}
        {ordersStatus === 'loading' && <Body muted>Učitavam narudžbe…</Body>}
        {ordersStatus === 'error' && (
          <>
            <Body muted>Ne mogu da učitam narudžbe. Provjeri vezu i pokušaj ponovo.</Body>
            <Button label="Pokušaj ponovo" onPress={refreshOrders} />
          </>
        )}
        {orders.length === 0 &&
          (ordersStatus === 'idle' || ordersStatus === 'ready') &&
          user !== null && <Body muted>Još nemaš narudžbi.</Body>}
        {orders.length === 0 && !client && <Body muted>Još nemaš narudžbi.</Body>}
        {orders.map((o) => {
          // A farm that is not in the catalog (not approved, hidden) must not make the order vanish.
          const farm = catalog.farms.find((f) => f.id === o.farmId);
          const farmName = farm?.name ?? 'Farma trenutno nije dostupna';
          const s = statusLabel[o.status];
          return (
            <View key={o.id} style={styles.card} accessibilityLabel={`Narudžba ${farmName}`}>
              <View style={styles.row}>
                <Text style={styles.farm}>{farmName}</Text>
                <Tag label={s.label} color={s.color} />
              </View>
              {o.lines.map((l) => (
                <View key={l.productId} style={styles.row}>
                  <Body>
                    {l.qty} × {l.name}
                  </Body>
                  <Body>{formatEur(l.qty * l.priceCents)}</Body>
                </View>
              ))}
              <View style={[styles.row, styles.divider]}>
                <Text style={styles.total}>Ukupno {formatEur(o.totalCents)}</Text>
              </View>
              <Body muted style={styles.small}>
                {farm
                  ? `Preuzimanje ${formatPickupDate(o.pickupDate)} · ${farm.pickupHours} · ${farm.pickupAddress}`
                  : `Preuzimanje ${formatPickupDate(o.pickupDate)}`}
              </Body>
              {o.buyerNote ? (
                <View style={styles.quote} accessibilityLabel={`Tvoja poruka: ${o.buyerNote}`}>
                  <Text style={styles.quoteLabel}>Tvoja poruka farmi</Text>
                  <Text style={styles.quoteText}>{o.buyerNote}</Text>
                </View>
              ) : null}
              {o.sellerNote ? (
                <View style={styles.quote} accessibilityLabel={`Odgovor farme: ${o.sellerNote}`}>
                  <Text style={styles.quoteLabel}>Odgovor farme</Text>
                  <Text style={styles.quoteText}>{o.sellerNote}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
        <Button label="Nastavi kupovinu" variant="light" onPress={() => router.navigate('/')} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 8,
    ...shadow.soft,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  farm: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink, flexShrink: 1 },
  divider: { borderTopWidth: 1, borderTopColor: colors.photo, paddingTop: 8 },
  total: { fontFamily: fonts.bodyBlack, fontSize: 15, color: colors.ink },
  small: { fontSize: 13 },
  quote: { backgroundColor: colors.cream, borderRadius: radii.button, padding: 12, gap: 2 },
  quoteLabel: { fontFamily: fonts.bodyBlack, fontSize: 12, color: colors.muted },
  quoteText: { fontFamily: fonts.body, fontSize: 15, color: colors.ink },
});
