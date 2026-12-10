import { StyleSheet, Text } from 'react-native';

import { colors, fonts, radii, shadow } from '@/theme/tokens';

import { Squish } from './squish';

type Variant = 'primary' | 'dark' | 'light';

const bg: Record<Variant, string> = { primary: colors.leaf, dark: colors.ink, light: colors.white };
const fg: Record<Variant, string> = { primary: colors.ink, dark: colors.white, light: colors.ink };

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
}: {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
}) {
  return (
    <Squish
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.btn, { backgroundColor: bg[variant], opacity: disabled ? 0.5 : 1 }]}
    >
      <Text style={[styles.label, { color: fg[variant] }]}>{label}</Text>
    </Squish>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: radii.button,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  label: { fontFamily: fonts.bodyBlack, fontSize: 15 },
});
