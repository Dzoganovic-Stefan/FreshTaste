import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/state/auth';
import { colors } from '@/theme/tokens';

import { Button } from './button';
import { FarmIcon } from './farm-icon';
import { Body, Heading } from './text';

/**
 * Only a signed-in seller gets through. A buyer is sent back to the account tab, nobody signed in
 * is asked to sign in. This is for comfort: the database enforces the same rules (RLS).
 */
export function SellerGate({ children }: { children: React.ReactNode }) {
  const { client, user, profile, profileError, ready, reloadProfile } = useAuth();

  if (!client) {
    return (
      <Notice title="Probni režim">
        <Body muted style={styles.center}>
          Ekrani prodavca rade tek kad je aplikacija povezana sa bazom.
        </Body>
        <Button label="Nazad" variant="light" onPress={() => router.replace('/account')} />
      </Notice>
    );
  }
  if (!ready) {
    return (
      <Notice title="Provjeravam prijavu…">
        <View />
      </Notice>
    );
  }
  if (!user) {
    return (
      <Notice title="Prijavi se">
        <Body muted style={styles.center}>
          Ovaj dio je za prodavce. Prijavi se svojim prodavačkim nalogom.
        </Body>
        <Button
          label="Prijavi se"
          onPress={() => router.replace({ pathname: '/login', params: { next: '/account' } })}
        />
      </Notice>
    );
  }
  if (profileError) {
    return (
      <Notice title="Ne mogu da učitam profil">
        <Body muted style={styles.center}>
          Provjeri internet vezu i pokušaj ponovo.
        </Body>
        <Button label="Učitaj profil" onPress={() => void reloadProfile()} />
      </Notice>
    );
  }
  if (profile?.role !== 'seller') return <Redirect href="/account" />;
  return <>{children}</>;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SafeAreaView style={styles.screen}>
      <FarmIcon name="barn" size={64} />
      <Heading size={30} style={styles.center}>
        {title}
      </Heading>
      {children}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'stretch',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
  },
  center: { textAlign: 'center', alignSelf: 'center' },
});
