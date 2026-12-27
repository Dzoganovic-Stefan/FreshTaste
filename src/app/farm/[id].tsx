import { router, useLocalSearchParams } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { farmDetail } from '@/data/catalog';
import { useCatalog } from '@/data/catalog-provider';
import { formatKm } from '@/lib/format';
import { useBuyerLocation } from '@/lib/use-buyer-location';
import { colors, fonts, radii, shadow } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmAvatar } from '@/ui/farm-avatar';
import { FarmIcon } from '@/ui/farm-icon';
import { IconButton } from '@/ui/icon-button';
import { NavIcon } from '@/ui/nav-icon';
import { ProductCard } from '@/ui/product-card';
import { useStore } from '@/state/store';
import { Body, Heading } from '@/ui/text';

const stickerColors = [colors.sunny, colors.bubblegum, colors.sky];

export default function FarmScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const loc = useBuyerLocation();
  const { dispatch } = useStore();
  const { catalog } = useCatalog();
  const farm = farmDetail(catalog, id, loc.coords);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/farms'));

  if (!farm) {
    return (
      <SafeAreaView style={[styles.screen, styles.center]}>
        <Heading>Farma nije pronađena</Heading>
        <Button label="Nazad na farme" onPress={() => router.replace('/farms')} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.cover}>
          <FarmIcon name="barn" size={56} />
        </View>
        <SafeAreaView edges={['top']} style={styles.backWrap}>
          <IconButton icon="back" label="Nazad" onPress={back} />
        </SafeAreaView>

        <View style={styles.body}>
          <View style={styles.avatar}>
            <FarmAvatar name={farm.name} logoUrl={farm.logoUrl} size={84} />
          </View>
          <Heading size={30}>{farm.name}</Heading>
          <Body muted>
            {farm.town} · {formatKm(farm.distanceKm)}
          </Body>
          <Body>{farm.description}</Body>

          <View style={styles.pickup}>
            <Text style={styles.pickupTitle}>Preuzimanje na farmi</Text>
            <View style={styles.row}>
              <NavIcon name="pin" color={colors.deepGreen} size={18} />
              <Body>{farm.pickupAddress}</Body>
            </View>
            <View style={styles.row}>
              <NavIcon name="clock" color={colors.deepGreen} size={18} />
              <Body>{farm.pickupHours}</Body>
            </View>
            <Body muted style={styles.small}>
              Plaćanje gotovinom ili karticom pri preuzimanju.
            </Body>
          </View>

          <Heading>Proizvodi</Heading>
          <View style={styles.grid}>
            {farm.products.map((p, i) => (
              <View key={p.id} style={styles.half}>
                <ProductCard
                  name={p.name}
                  farmName={farm.name}
                  distanceKm={farm.distanceKm}
                  priceCents={p.priceCents}
                  photoUrl={p.photoUrl}
                  soldOut={!p.inStock}
                  stickerColor={stickerColors[i % stickerColors.length]}
                  onAdd={() => dispatch({ type: 'add', productId: p.id })}
                />
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  content: { paddingBottom: 48 },
  cover: {
    height: 200,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomLeftRadius: radii.sheet,
    borderBottomRightRadius: radii.sheet,
  },
  backWrap: { position: 'absolute', top: 12, left: 16 },
  body: { paddingHorizontal: 20, gap: 10, marginTop: -42 },
  avatar: { alignSelf: 'flex-start', borderRadius: 999, ...shadow.soft },
  pickup: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    gap: 8,
    ...shadow.soft,
  },
  pickupTitle: { fontFamily: fonts.heading, fontSize: 18, color: colors.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  small: { fontSize: 13 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 12 },
  half: { width: '47.5%' },
});
