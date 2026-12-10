import { StyleSheet, Text } from 'react-native';

import { categories, type CategoryId, colors, fonts, radii } from '@/theme/tokens';

import { FarmIcon } from './farm-icon';
import { Squish } from './squish';

export function CategoryTile({
  id,
  selected,
  onPress,
}: {
  id: CategoryId;
  selected?: boolean;
  onPress?: () => void;
}) {
  const c = categories.find((x) => x.id === id)!;
  return (
    <Squish
      accessibilityRole="button"
      accessibilityLabel={c.label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.tile, { backgroundColor: c.tint }, selected && styles.selected]}
    >
      <FarmIcon name={c.icon} size={34} />
      <Text style={styles.label}>{c.label}</Text>
    </Squish>
  );
}

const styles = StyleSheet.create({
  tile: {
    height: 92,
    borderRadius: radii.tile,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  selected: { borderWidth: 3, borderColor: colors.deepGreen },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
});
