import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/state/auth';
import { useStore } from '@/state/store';
import { useAutoRefresh } from '@/state/use-auto-refresh';
import { colors, fonts, radii, shadow } from '@/theme/tokens';

import { NavIcon } from './nav-icon';
import { Squish } from './squish';

/**
 * "Čeka potvrdu farme: 2" for a buyer with pending orders; opens Moje narudžbe. Nothing for a seller
 * (their orders are the orders of their farm) or a signed-out visitor. While the screen is open the
 * orders are refreshed quietly, so the number follows the farm's answer.
 */
export function PendingBanner() {
  const { orders, syncOrders } = useStore();
  const { client, user, profile } = useAuth();
  // Without Supabase keys there is no login: orders live on this device and are the visitor's own.
  const isBuyer = !client || (!!user && profile?.role === 'buyer');
  useAutoRefresh(syncOrders, isBuyer);

  const pending = orders.filter((o) => o.status === 'pending').length;
  if (!isBuyer || pending === 0) return null;

  const label = `Čeka potvrdu farme: ${pending}`;
  return (
    <Squish
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push('/orders')}
      style={styles.banner}
    >
      <View style={styles.row}>
        <Text style={styles.text}>{label}</Text>
        <NavIcon name="chevron" color={colors.ink} size={20} />
      </View>
    </Squish>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.sunny,
    borderRadius: radii.button,
    paddingHorizontal: 16,
    minHeight: 48,
    justifyContent: 'center',
    ...shadow.soft,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  text: { fontFamily: fonts.bodyBlack, fontSize: 15, color: colors.ink, flexShrink: 1 },
});
