import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { Body, Heading } from '@/ui/text';

import type { Catalog } from './catalog';
import { loadCatalog } from './repository';

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; catalog: Catalog };

type Value = { catalog: Catalog; reload: () => void };

const CatalogContext = createContext<Value | null>(null);

/**
 * Loads the catalog once and renders `children` only when it is ready; until then a loading
 * screen, or an error with a retry button. Pass `initialCatalog` to skip loading (tests).
 */
export function CatalogProvider({
  children,
  initialCatalog,
  load = loadCatalog,
}: {
  children: React.ReactNode;
  initialCatalog?: Catalog;
  load?: () => Promise<Catalog>;
}) {
  const [state, setState] = useState<State>(
    initialCatalog ? { status: 'ready', catalog: initialCatalog } : { status: 'loading' },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (initialCatalog) return;
    let cancelled = false;
    load().then(
      (catalog) => !cancelled && setState({ status: 'ready', catalog }),
      (e: unknown) =>
        !cancelled &&
        setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [initialCatalog, load, attempt]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);
  const value = useMemo(
    () => (state.status === 'ready' ? { catalog: state.catalog, reload } : null),
    [state, reload],
  );

  if (!value) {
    return (
      <View style={styles.screen}>
        <FarmIcon name="barn" size={64} />
        {state.status === 'error' ? (
          <>
            <Heading size={30}>Ne mogu da učitam farme</Heading>
            <Body muted>Provjeri internet vezu i pokušaj ponovo.</Body>
            <Button label="Pokušaj ponovo" onPress={reload} />
          </>
        ) : (
          <Body muted>Učitavam farme…</Body>
        )}
      </View>
    );
  }
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): Value {
  const v = useContext(CatalogContext);
  if (!v) throw new Error('useCatalog must be used inside a ready <CatalogProvider>');
  return v;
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
});
