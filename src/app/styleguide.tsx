import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { categories, colors, fonts } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { CategoryTile } from '@/ui/category-tile';
import { FarmIcon, farmIconNames } from '@/ui/farm-icon';
import { PriceSticker } from '@/ui/price-sticker';
import { ProductCard } from '@/ui/product-card';
import { Tag } from '@/ui/tag';
import { Body, Heading } from '@/ui/text';

const swatches: [string, string][] = [
  ['Leaf green', colors.leaf],
  ['Deep green', colors.deepGreen],
  ['Ink', colors.ink],
  ['Cream', colors.cream],
  ['Sunny', colors.sunny],
  ['Bubblegum', colors.bubblegum],
  ['Sky', colors.sky],
  ['Grape', colors.grape],
];

export default function StyleguideScreen() {
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Tag label="Style guide" />
        <Heading size={30}>FreshTaste izgled</Heading>
        <Body muted>Svijetlo i prijateljski: zaobljeni oblici, pastelne pločice, farm ikone.</Body>

        <Heading>Boje</Heading>
        <View style={styles.row}>
          {swatches.map(([name, hex]) => (
            <View key={name} style={styles.swatchWrap}>
              <View style={[styles.swatch, { backgroundColor: hex }]} />
              <Text style={styles.caption}>{name}</Text>
            </View>
          ))}
        </View>

        <Heading>Tipografija</Heading>
        <Heading size={38}>Baloo 2 38</Heading>
        <Body>Nunito Bold 15 za tekst</Body>

        <Heading>Dugmad i oznake</Heading>
        <View style={styles.row}>
          <Button label="Dodaj u korpu" />
          <Button label="Tamno" variant="dark" />
          <PriceSticker cents={950} />
        </View>

        <Heading>Kategorije</Heading>
        <View style={styles.grid}>
          {categories.map((c) => (
            <View key={c.id} style={styles.third}>
              <CategoryTile id={c.id} />
            </View>
          ))}
        </View>

        <Heading>Farm ikone</Heading>
        <View style={styles.row}>
          {farmIconNames.map((n) => (
            <View key={n} style={styles.iconBox}>
              <FarmIcon name={n} />
            </View>
          ))}
        </View>

        <Heading>Kartica proizvoda</Heading>
        <View style={styles.row}>
          <View style={styles.half}>
            <ProductCard
              name="Livadski med"
              farmName="Pčelinjak Brdo"
              distanceKm={3}
              priceCents={950}
            />
          </View>
          <View style={styles.half}>
            <ProductCard
              name="Paradajz"
              farmName="Zelena dolina"
              distanceKm={0.8}
              priceCents={450}
              stickerColor={colors.bubblegum}
            />
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 12, paddingBottom: 48 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  third: { width: '31%', flexGrow: 1 },
  half: { width: '47%', flexGrow: 1 },
  swatchWrap: { width: 72, gap: 4 },
  swatch: { height: 48, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(27,43,34,0.08)' },
  caption: { fontFamily: fonts.body, fontSize: 11, color: colors.body },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.mint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
