import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DEFAULT_LOCATION, listProducts, nearbyFarms, sampleCatalog } from '@/data/catalog';
import { categories, type CategoryId, colors, fonts, shadow } from '@/theme/tokens';
import { CategoryTile } from '@/ui/category-tile';
import { NavIcon } from '@/ui/nav-icon';
import { ProductCard } from '@/ui/product-card';
import { Body, Heading } from '@/ui/text';

const stickerColors = [colors.sunny, colors.bubblegum, colors.sky];

export default function HomeScreen() {
  const [category, setCategory] = useState<CategoryId | undefined>();
  const [query, setQuery] = useState('');

  const farms = useMemo(() => nearbyFarms(sampleCatalog, DEFAULT_LOCATION), []);
  const products = useMemo(
    () => listProducts(sampleCatalog, DEFAULT_LOCATION, { category, query }),
    [category, query],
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
          <Text style={styles.locationText}>Podgorica</Text>
        </View>

        <Heading size={38} style={styles.hero}>
          Svježe sa farmi{'\n'}
          <Text style={{ color: colors.leaf }}>u tvojoj blizini</Text>
        </Heading>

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
            <View key={f.id} style={styles.farm}>
              <View style={styles.farmRing}>
                <View style={styles.farmPhoto}>
                  <Text style={styles.farmInitial}>{f.name[0]}</Text>
                </View>
              </View>
              <Text style={styles.farmName} numberOfLines={1}>
                {f.name}
              </Text>
            </View>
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
  farmRing: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: colors.leaf,
    padding: 3,
  },
  farmPhoto: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: colors.photo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  farmInitial: { fontFamily: fonts.heading, fontSize: 20, color: colors.muted },
  farmName: { fontFamily: fonts.body, fontSize: 11, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between' },
  third: { width: '30%', flexGrow: 1 },
  half: { width: '47%' },
});
