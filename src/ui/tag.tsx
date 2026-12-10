import { Text, View } from 'react-native';

import { colors, fonts, radii } from '@/theme/tokens';

export function Tag({ label, color = colors.leaf }: { label: string; color?: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: color,
        borderRadius: radii.pill,
        paddingHorizontal: 10,
        paddingVertical: 4,
      }}
    >
      <Text style={{ fontFamily: fonts.bodyBlack, fontSize: 11, color: colors.ink }}>{label}</Text>
    </View>
  );
}
