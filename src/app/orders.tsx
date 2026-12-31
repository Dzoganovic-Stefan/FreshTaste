import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useCatalog } from '@/data/catalog-provider';
import type { Order, OrderStatus } from '@/data/types';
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

const STALE_ANSWERED = 'Farma je već odgovorila na narudžbu, pa se više ne može otkazati ovdje.';
const STALE_NOT_RELOADED =
  'Narudžba se u međuvremenu promijenila, ali listu nisam uspio da osvježim. Provjeri vezu i pokušaj ponovo.';
const NOT_CANCELLED = 'Narudžba nije otkazana. Osvježi listu i pokušaj ponovo.';

type Notice = { orderId: string; kind: 'error' | 'info'; text: string };

/**
 * The text under an order after a cancel attempt, chosen from the status the card has NOW: a refresh
 * can move the order on after the notice was made, and an old text must not stay next to a new status.
 * pending = what the attempt left; cancelled = nothing (the status says it); anything else = the farm
 * answered.
 */
function noticeFor(notice: Notice | null, o: Order): Pick<Notice, 'kind' | 'text'> | null {
  if (notice?.orderId !== o.id || o.status === 'cancelled') return null;
  if (o.status === 'pending') return notice;
  return { kind: 'info', text: STALE_ANSWERED };
}

/** What the buyer is told when the cancel found the order no longer pending (null: nothing to add). */
function staleNotice(status: OrderStatus | null): Pick<Notice, 'kind' | 'text'> | null {
  if (status === 'cancelled') return null; // already cancelled: the new status on the card says it
  if (status === null) return { kind: 'info', text: STALE_NOT_RELOADED };
  if (status === 'pending') return { kind: 'error', text: NOT_CANCELLED };
  return { kind: 'info', text: STALE_ANSWERED };
}

export default function OrdersScreen() {
  const { orders, ordersStatus, refreshOrders, syncOrders, cancelOrder } = useStore();
  const { client, user, profile, profileError, ready, reloadProfile } = useAuth();
  const { catalog } = useCatalog();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const isSeller = profile?.role === 'seller';
  // Statuses and replies refresh quietly when the screen opens and every 30 s while it is open.
  useAutoRefresh(syncOrders, !isSeller);

  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const lock = useRef(false); // one cancel at a time; a second tap is ignored, not sent

  const cancel = async (o: Order) => {
    if (lock.current) return;
    lock.current = true;
    setBusyId(o.id);
    setNotice(null);
    try {
      const res = await cancelOrder(o.id);
      setConfirming(null);
      if (res.kind === 'stale') {
        const n = staleNotice(res.status);
        if (n) setNotice({ orderId: o.id, ...n });
      }
    } catch (e) {
      setNotice({
        orderId: o.id,
        kind: 'error',
        text: e instanceof Error ? e.message : NOT_CANCELLED,
      });
      void syncOrders(); // show what the server really holds
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  };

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
          const pending = o.status === 'pending';
          const here = busyId === o.id;
          const busy = busyId !== null;
          const note = noticeFor(notice, o);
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
              {note && (
                <Text
                  style={note.kind === 'error' ? styles.error : styles.info}
                  accessibilityRole="alert"
                >
                  {note.text}
                </Text>
              )}
              {pending &&
                (confirming === o.id ? (
                  <>
                    <Body>Otkazati ovu narudžbu? Farma će vidjeti da je otkazana.</Body>
                    <View style={styles.actions}>
                      <View style={styles.flex}>
                        <Button
                          label={here ? 'Čuvam…' : 'Da, otkaži'}
                          variant="dark"
                          disabled={busy}
                          onPress={() => void cancel(o)}
                        />
                      </View>
                      <View style={styles.flex}>
                        <Button
                          label="Odustani"
                          variant="light"
                          disabled={busy}
                          onPress={() => setConfirming(null)}
                        />
                      </View>
                    </View>
                  </>
                ) : (
                  <Button
                    label="Otkaži narudžbu"
                    variant="light"
                    disabled={busy}
                    onPress={() => {
                      setNotice(null);
                      setConfirming(o.id);
                    }}
                  />
                ))}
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
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
  info: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.deepGreen },
  actions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
