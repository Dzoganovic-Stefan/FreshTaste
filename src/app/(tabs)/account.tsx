import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { roleLabel } from '@/lib/auth';
import { useAuth } from '@/state/auth';
import { useStore } from '@/state/store';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { PendingBanner } from '@/ui/pending-banner';
import { Tag } from '@/ui/tag';
import { Body, Heading } from '@/ui/text';

const login = (mode: 'login' | 'register') =>
  router.push({ pathname: '/login', params: { mode, next: '/account' } });

export default function AccountScreen() {
  const { orders, ordersStatus } = useStore();
  const { client, user, profile, profileError, ready, signOut, reloadProfile } = useAuth();
  const ordersLabel =
    ordersStatus === 'ready' || ordersStatus === 'idle'
      ? `Moje narudžbe (${orders.length})`
      : 'Moje narudžbe';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <FarmIcon name="tractor" size={56} />
        <Heading size={30}>Nalog</Heading>
        <PendingBanner />

        {client && !ready && <Body muted>Provjeravam prijavu…</Body>}

        {client && ready && !user && (
          <>
            <Body muted style={styles.center}>
              Farme i proizvode možeš gledati bez naloga. Prijava ti treba kad želiš da naručiš.
            </Body>
            <Button label="Prijavi se" onPress={() => login('login')} />
            <Button label="Registruj se" variant="light" onPress={() => login('register')} />
          </>
        )}

        {client && user && (
          <>
            <View style={styles.card} accessibilityLabel="Podaci o nalogu">
              <Row label="Ime" value={profile?.displayName || '—'} />
              <Row label="Email" value={user.email} />
              <View style={styles.row}>
                <Text style={styles.label}>Uloga</Text>
                {profile ? (
                  <Tag
                    label={roleLabel[profile.role]}
                    color={profile.role === 'seller' ? colors.sunny : colors.mint}
                  />
                ) : (
                  <Text style={styles.value}>—</Text>
                )}
              </View>
            </View>
            {profileError && (
              <>
                <Body muted style={styles.center}>
                  Ne mogu da učitam tvoj profil. Provjeri internet vezu i pokušaj ponovo.
                </Body>
                <Button label="Učitaj profil" onPress={() => void reloadProfile()} />
              </>
            )}
            {profile?.role === 'seller' && (
              <>
                <Button label="Moja farma" onPress={() => router.push('/seller/farm')} />
                <Button
                  label="Moji proizvodi"
                  variant="light"
                  onPress={() => router.push('/seller/products')}
                />
                <Button
                  label="Narudžbe farme"
                  variant="light"
                  onPress={() => router.push('/seller/orders')}
                />
              </>
            )}
            {profile?.role !== 'seller' && (
              <Button label={ordersLabel} variant="light" onPress={() => router.push('/orders')} />
            )}
            <Button label="Odjavi se" variant="dark" onPress={() => void signOut()} />
          </>
        )}

        {!client && (
          <>
            <Body muted style={styles.center}>
              Probni režim: aplikacija nije povezana sa bazom, pa prijave nema.
            </Body>
            <Button label={ordersLabel} variant="light" onPress={() => router.push('/orders')} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, styles.valueFlex]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { alignItems: 'stretch', gap: 12, padding: 24, paddingBottom: 120 },
  center: { textAlign: 'center' },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 12,
    ...shadow.soft,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  label: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
  value: { fontFamily: fonts.bodyBlack, fontSize: 15, color: colors.ink },
  valueFlex: { flexShrink: 1, textAlign: 'right' },
});
