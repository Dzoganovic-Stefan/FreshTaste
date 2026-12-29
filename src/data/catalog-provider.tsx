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

type Value = {
  catalog: Catalog;
  /** Loads again behind a loading screen (retry button). */
  reload: () => void;
  /** Loads again quietly, e.g. after a seller saved a farm or product; a failure keeps the old data. */
  refresh: () => void;
};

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
  // Each request has a number; `silent` ones (refresh) never replace the app with an error screen.
  const [request, setRequest] = useState({ n: 0, silent: false });

  useEffect(() => {
    if (initialCatalog) return;
    let cancelled = false;
    const { silent } = request;
    load().then(
      (catalog) => !cancelled && setState({ status: 'ready', catalog }),
      (e: unknown) =>
        !cancelled &&
        !silent &&
        setState({ status: 'error', message: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [initialCatalog, load, request]);

  const reload = useCallback(() => {
    setState({ status: 'loading' });
    setRequest((r) => ({ n: r.n + 1, silent: false }));
  }, []);
  const refresh = useCallback(() => {
    setRequest((r) => ({ n: r.n + 1, silent: true }));
  }, []);
  const value = useMemo(
    () => (state.status === 'ready' ? { catalog: state.catalog, reload, refresh } : null),
    [state, reload, refresh],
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
