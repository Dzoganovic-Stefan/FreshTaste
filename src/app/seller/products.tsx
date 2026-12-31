import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useCatalog } from '@/data/catalog-provider';
import { deleteProduct, setProductInStock } from '@/data/seller';
import type { Product } from '@/data/types';
import { useAuth } from '@/state/auth';
import { useSeller } from '@/state/seller';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { PriceSticker } from '@/ui/price-sticker';
import { SellerScreen } from '@/ui/seller-screen';
import { Squish } from '@/ui/squish';
import { Tag } from '@/ui/tag';
import { Body } from '@/ui/text';

export default function MyProductsScreen() {
  const { state, reload } = useSeller();
  const { client } = useAuth();
  const { refresh } = useCatalog();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The lock is a ref: two quick taps run before React re-renders, so `busyId` is still null for the
  // second one. The state only drives what the seller sees.
  const lock = useRef(false);

  if (state.status === 'loading') {
    return (
      <SellerScreen title="Moji proizvodi">
        <Body muted>Učitavam proizvode…</Body>
      </SellerScreen>
    );
  }
  if (state.status === 'error') {
    return (
      <SellerScreen title="Moji proizvodi">
        <Body muted>Ne mogu da učitam proizvode. Provjeri vezu i pokušaj ponovo.</Body>
        <Button label="Pokušaj ponovo" onPress={() => void reload()} />
      </SellerScreen>
    );
  }
  // A seller without a farm makes the farm first: products belong to a farm.
  if (!state.farm) return <Redirect href="/seller/farm" />;
  const { farm, products } = state;

  /**
   * Starts one change; only one can run at a time. Answers at once whether it started: false when
   * another change is saving (the seller is told, so a tap is never silently lost) or there is no
   * connection. The work itself goes on in the background.
   */
  const run = (id: string, work: () => Promise<void>): boolean => {
    if (!client) return false;
    if (lock.current) {
      setError('Čuvanje je u toku. Sačekaj da se završi, pa pokušaj ponovo.');
      return false;
    }
    lock.current = true;
    setError(null);
    setBusyId(id);
    void (async () => {
      try {
        await work();
        await reload();
        refresh();
        setError(null); // also clears "saving is in progress" that a second tap may have set
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Nešto nije uspjelo. Pokušaj ponovo.');
      } finally {
        lock.current = false;
        setBusyId(null);
      }
    })();
    return true;
  };

  const setStock = (p: Product, inStock: boolean) => {
    if (p.inStock === inStock) return;
    run(p.id, () => setProductInStock(client!, p.id, inStock));
  };
  // The confirmation stays open until the delete has really started: if another change is saving,
  // the seller sees the message and can press "Da, obriši" again.
  const remove = (p: Product) => {
    if (run(p.id, () => deleteProduct(client!, p))) setConfirming(null);
  };
  const busy = busyId !== null;

  return (
    <SellerScreen title="Moji proizvodi">
      {!farm.approved && (
        <View style={styles.banner} accessibilityLabel="Farma čeka odobrenje">
          <Tag label="Čeka odobrenje" color={colors.sunny} />
          <Body muted style={styles.small}>
            Dok farmu ne odobrimo, proizvode vidiš samo ti i niko ne može da naruči.
          </Body>
        </View>
      )}
      {busy && (
        <Text
          style={styles.saving}
          accessibilityRole="progressbar"
          accessibilityLabel="Čuvanje u toku"
        >
          Čuvanje u toku…
        </Text>
      )}
      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      {products.length === 0 && <Body muted>Još nemaš proizvoda. Dodaj prvi.</Body>}
      {products.map((p) => (
        <View key={p.id} style={styles.card} accessibilityLabel={`Proizvod ${p.name}`}>
          <View style={styles.top}>
            <View style={styles.photo}>
              {p.photoUrl ? (
                <Image source={{ uri: p.photoUrl }} style={styles.image} contentFit="cover" />
              ) : null}
            </View>
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={2}>
                {p.name}
              </Text>
              <Body muted style={styles.small}>
                {p.unit}
              </Body>
              <PriceSticker cents={p.priceCents} />
            </View>
          </View>
          <View style={styles.toggle} accessibilityRole="radiogroup">
            <Squish
              accessibilityRole="radio"
              accessibilityLabel={`Ima: ${p.name}`}
              accessibilityState={{ selected: p.inStock }}
              onPress={() => setStock(p, true)}
              style={[styles.seg, p.inStock && styles.segIn, busy && styles.dim]}
            >
              <Text style={styles.segText}>Ima</Text>
            </Squish>
            <Squish
              accessibilityRole="radio"
              accessibilityLabel={`Nema: ${p.name}`}
              accessibilityState={{ selected: !p.inStock }}
              onPress={() => setStock(p, false)}
              style={[styles.seg, !p.inStock && styles.segOut, busy && styles.dim]}
            >
              <Text style={styles.segText}>Nema</Text>
            </Squish>
          </View>
          {confirming === p.id ? (
            <View style={styles.actions}>
              <View style={styles.flex}>
                <Button label="Da, obriši" variant="dark" onPress={() => remove(p)} />
              </View>
              <View style={styles.flex}>
                <Button label="Odustani" variant="light" onPress={() => setConfirming(null)} />
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              <View style={styles.flex}>
                <Button
                  label="Izmijeni"
                  variant="light"
                  onPress={() => router.push({ pathname: '/seller/product', params: { id: p.id } })}
                />
              </View>
              <View style={styles.flex}>
                <Button label="Obriši" variant="light" onPress={() => setConfirming(p.id)} />
              </View>
            </View>
          )}
        </View>
      ))}
      <Button label="+ Dodaj proizvod" onPress={() => router.push('/seller/product')} />
      <Button label="Moja farma" variant="light" onPress={() => router.push('/seller/farm')} />
    </SellerScreen>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 14,
    gap: 8,
    ...shadow.soft,
  },
  small: { fontSize: 13 },
  error: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.danger },
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 14,
    gap: 12,
    ...shadow.soft,
  },
  top: { flexDirection: 'row', gap: 12 },
  photo: {
    width: 84,
    height: 84,
    borderRadius: 18,
    backgroundColor: colors.photo,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  info: { flex: 1, gap: 4 },
  name: { fontFamily: fonts.bodyBlack, fontSize: 16, color: colors.ink },
  toggle: { flexDirection: 'row', gap: 8 },
  seg: {
    flex: 1,
    height: 40,
    borderRadius: radii.pill,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  segIn: { backgroundColor: colors.mint, borderColor: colors.deepGreen },
  segOut: { backgroundColor: '#F9E0DE', borderColor: colors.danger },
  dim: { opacity: 0.5 },
  saving: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.ink },
  segText: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.ink },
  actions: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
