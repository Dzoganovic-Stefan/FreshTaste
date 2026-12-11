import { Image } from 'expo-image';
import { Text, View } from 'react-native';

import { colors, fonts } from '@/theme/tokens';

/** Farm logo in a leaf-green ring; falls back to the initial until the seller uploads a photo. */
export function FarmAvatar({
  name,
  logoUrl,
  size = 64,
}: {
  name: string;
  logoUrl: string | null;
  size?: number;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 3,
        borderColor: colors.leaf,
        padding: 3,
        backgroundColor: colors.white,
      }}
    >
      {logoUrl ? (
        <Image
          source={{ uri: logoUrl }}
          style={{ flex: 1, borderRadius: size }}
          contentFit="cover"
        />
      ) : (
        <View
          style={{
            flex: 1,
            borderRadius: size,
            backgroundColor: colors.photo,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontFamily: fonts.heading, fontSize: size * 0.32, color: colors.muted }}>
            {name[0]}
          </Text>
        </View>
      )}
    </View>
  );
}
