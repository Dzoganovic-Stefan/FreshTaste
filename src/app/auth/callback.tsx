import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { exchangeLoginCode, safeNext } from '@/lib/auth';
import { useAuth } from '@/state/auth';
import { colors } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { Body, Heading } from '@/ui/text';

/** Magic-link landing page: freshtaste://auth/callback?code=…&next=/cart */
export default function AuthCallbackScreen() {
  const { code, next, error_description } = useLocalSearchParams<{
    code?: string;
    next?: string;
    error_description?: string;
  }>();
  const { client, user, ready } = useAuth();
  const started = useRef(false);
  const [failure, setFailure] = useState<string | null>(null);
  const target = safeNext(next);

  useEffect(() => {
    if (started.current || !client) return;
    if (code) {
      started.current = true;
      exchangeLoginCode(client, code).then(
        () => router.replace(target),
        (e: Error) => setFailure(e.message),
      );
    }
  }, [client, code, target]);

  // Already signed in (e.g. the page was reloaded after the exchange): just continue.
  useEffect(() => {
    if (user) router.replace(target);
  }, [user, target]);

  const message =
    failure ??
    (error_description ? 'Link nije ispravan ili je istekao. Zatraži novi.' : null) ??
    (ready && !code && !user ? 'Link nije ispravan. Zatraži novi.' : null);

  return (
    <SafeAreaView style={styles.screen}>
      <FarmIcon name="basket" size={64} />
      {message ? (
        <>
          <Heading size={30}>Prijava nije uspjela</Heading>
          <Body muted style={styles.text}>
            {message}
          </Body>
          <Button
            label="Nazad na prijavu"
            onPress={() => router.replace({ pathname: '/login', params: { next: target } })}
          />
        </>
      ) : (
        <Body muted>Prijavljujem te…</Body>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
  },
  text: { textAlign: 'center' },
});
