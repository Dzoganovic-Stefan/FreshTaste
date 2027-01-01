import { Link, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listProducts, nearbyFarms } from '@/data/catalog';
import { useCatalog } from '@/data/catalog-provider';
import { useBuyerLocation } from '@/lib/use-buyer-location';
import { categories, type CategoryId, colors, fonts, shadow } from '@/theme/tokens';
import { CategoryTile } from '@/ui/category-tile';
import { FarmAvatar } from '@/ui/farm-avatar';
import { NavIcon } from '@/ui/nav-icon';
import { PendingBanner } from '@/ui/pending-banner';
import { ProductCard } from '@/ui/product-card';
import { useStore } from '@/state/store';
import { Squish } from '@/ui/squish';
import { Body, Heading } from '@/ui/text';

const stickerColors = [colors.sunny, colors.bubblegum, colors.sky];

export default function HomeScreen() {
  const [category, setCategory] = useState<CategoryId | undefined>();
  const [query, setQuery] = useState('');
  const loc = useBuyerLocation();
  const { dispatch } = useStore();
  const { catalog } = useCatalog();

  const farms = useMemo(() => nearbyFarms(catalog, loc.coords), [catalog, loc.coords]);
  const products = useMemo(
    () => listProducts(catalog, loc.coords, { category, query }),
    [catalog, category, query, loc.coords],
  );
  const listTitle = category
    ? categories.find((c) => c.id === category)!.label
    : query
      ? 'Rezultati pretrage'
      : 'Najbliže tebi';

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.locationPill}>
          <NavIcon name="pin" color={colors.deepGreen} size={18} />
          <Text style={styles.locationText}>{loc.label}</Text>
        </View>

        <Heading size={38} style={styles.hero}>
          Svježe sa farmi{'\n'}
          <Text style={{ color: colors.leaf }}>u tvojoj blizini</Text>
        </Heading>

        <PendingBanner />

        <View style={styles.search}>
          <NavIcon name="search" color={colors.muted} size={20} />
          <TextInput
            accessibilityLabel="Pretraga"
            placeholder="Traži jaja, med, sir..."
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            style={styles.searchInput}
          />
        </View>

        <View style={styles.sectionHead}>
          <Heading>Farme u blizini</Heading>
          <Link href="/farms" style={styles.seeAll}>
            Sve
          </Link>
        </View>
        <ScrollView
          style={styles.farmScroll}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.farmStrip}
        >
          {farms.map((f) => (
            <Squish
              key={f.id}
              accessibilityRole="button"
              accessibilityLabel={f.name}
              onPress={() => router.push({ pathname: '/farm/[id]', params: { id: f.id } })}
              style={styles.farm}
            >
              <FarmAvatar name={f.name} logoUrl={f.logoUrl} />
              <Text style={styles.farmName} numberOfLines={1}>
                {f.name}
              </Text>
            </Squish>
          ))}
        </ScrollView>

        <Heading>Kategorije</Heading>
        <View style={styles.grid}>
          {categories.map((c) => (
            <View key={c.id} style={styles.third}>
              <CategoryTile
                id={c.id}
                selected={category === c.id}
                onPress={() => setCategory((cur) => (cur === c.id ? undefined : c.id))}
              />
            </View>
          ))}
        </View>

        <Heading>{listTitle}</Heading>
        {products.length === 0 ? (
          <Body muted>Nema proizvoda za ovu pretragu.</Body>
        ) : (
          <View style={styles.grid}>
            {products.map((p, i) => (
              <View key={p.id} style={styles.half}>
                <ProductCard
                  name={p.name}
                  farmName={p.farmName}
                  distanceKm={p.distanceKm}
                  priceCents={p.priceCents}
                  photoUrl={p.photoUrl}
                  stickerColor={stickerColors[i % stickerColors.length]}
                  onAdd={() => dispatch({ type: 'add', productId: p.id })}
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 14, paddingBottom: 120 },
  locationPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: colors.mint,
  },
  locationText: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  hero: { marginTop: 4 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  searchInput: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  seeAll: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.deepGreen },
  farmStrip: { gap: 10, paddingHorizontal: 20 },
  farmScroll: { marginHorizontal: -20 },
  farm: { width: 72, alignItems: 'center', gap: 5 },
  farmName: { fontFamily: fonts.body, fontSize: 11, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  third: { width: '30%', flexGrow: 1 },
  half: { width: '47%' },
});
