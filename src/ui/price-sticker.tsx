import { Text, View } from 'react-native';

import { formatEur } from '@/lib/format';
import { colors, fonts, shadow } from '@/theme/tokens';

/** Tilted price sticker from the mockup product cards. */
export function PriceSticker({ cents, color = colors.sunny }: { cents: number; color?: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: color,
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 3,
        transform: [{ rotate: '-6deg' }],
        ...shadow.sticker,
      }}
    >
      <Text style={{ fontFamily: fonts.heading, fontSize: 16, color: colors.ink }}>
        {formatEur(cents)}
      </Text>
    </View>
  );
}
