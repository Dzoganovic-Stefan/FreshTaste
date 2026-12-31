import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

import { formatKm } from '@/lib/format';
import { colors, fonts, radii, shadow } from '@/theme/tokens';

import { NavIcon } from './nav-icon';
import { PriceSticker } from './price-sticker';
import { Tag } from './tag';
import { Squish } from './squish';

export type ProductCardProps = {
  name: string;
  farmName: string;
  distanceKm: number;
  priceCents: number;
  photoUrl?: string | null;
  stickerColor?: string;
  soldOut?: boolean;
  onPress?: () => void;
  /** Shows a + button that adds the product to the cart. */
  onAdd?: () => void;
};

/**
 * The card is a plain View with two buttons that are SIDE BY SIDE (a button inside a button is invalid
 * HTML on web and confuses screen readers): the card button (photo + text) and the "+" button, which
 * is placed over the top-right corner of the photo.
 */
export function ProductCard(p: ProductCardProps) {
  return (
    <View style={[styles.card, p.soldOut && styles.soldOut]}>
      <Squish
        accessibilityRole="button"
        accessibilityLabel={`${p.name}, ${p.farmName}`}
        onPress={p.onPress}
        style={styles.body}
      >
        <View style={styles.photoWrap}>
          {p.photoUrl ? (
            <Image source={{ uri: p.photoUrl }} style={styles.photo} contentFit="cover" />
          ) : (
            <View style={[styles.photo, styles.placeholder]}>
              <Text style={styles.placeholderText}>Fotografija</Text>
            </View>
          )}
          <View style={styles.sticker}>
            <PriceSticker cents={p.priceCents} color={p.stickerColor} />
          </View>
          {p.soldOut && (
            <View style={styles.soldOutTag}>
              <Tag label="Rasprodato" color={colors.white} />
            </View>
          )}
        </View>
        <View style={styles.meta}>
          <Text style={styles.name} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={styles.farm} numberOfLines={1}>
            {p.farmName} · {formatKm(p.distanceKm)}
          </Text>
        </View>
      </Squish>
      {p.onAdd && !p.soldOut && (
        <View style={styles.add}>
          <Squish
            accessibilityRole="button"
            accessibilityLabel={`Dodaj u korpu: ${p.name}`}
            onPress={p.onAdd}
            style={styles.addBtn}
          >
            <NavIcon name="plus" color={colors.ink} size={20} />
          </Squish>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 8,
    ...shadow.soft,
  },
  body: { gap: 6 },
  soldOut: { opacity: 0.6 },
  add: { position: 'absolute', top: 14, right: 14 }, // card padding 8 + 6 inside the photo
  addBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.leaf,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  soldOutTag: { position: 'absolute', top: 6, right: 6 },
  photoWrap: { height: 112 },
  photo: { ...StyleSheet.absoluteFill, borderRadius: 18 },
  placeholder: { backgroundColor: colors.photo, alignItems: 'center', justifyContent: 'center' },
  placeholderText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
  sticker: { position: 'absolute', left: 6, bottom: -8 },
  meta: { paddingTop: 8, paddingHorizontal: 4, paddingBottom: 2 },
  name: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.ink },
  farm: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
