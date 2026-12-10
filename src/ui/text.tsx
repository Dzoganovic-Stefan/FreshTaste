import { Text, type TextProps } from 'react-native';

import { colors, fonts } from '@/theme/tokens';

export function Heading({ size = 22, style, ...rest }: TextProps & { size?: 38 | 30 | 22 | 18 }) {
  return (
    <Text
      accessibilityRole="header"
      {...rest}
      style={[
        { fontFamily: fonts.heading, fontSize: size, lineHeight: size * 1.1, color: colors.ink },
        style,
      ]}
    />
  );
}

export function Body({ muted, style, ...rest }: TextProps & { muted?: boolean }) {
  return (
    <Text
      {...rest}
      style={[
        { fontFamily: fonts.body, fontSize: 15, color: muted ? colors.muted : colors.ink },
        style,
      ]}
    />
  );
}
