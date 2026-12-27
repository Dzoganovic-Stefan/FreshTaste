import { useState } from 'react';
import { StyleSheet, Text, TextInput, type TextInputProps, View } from 'react-native';

import { colors, fonts, radii, shadow } from '@/theme/tokens';

/** Labelled input in the style of the home search bar; the border turns green on focus. */
export function TextField({
  label,
  style,
  onFocus,
  onBlur,
  ...rest
}: TextInputProps & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[styles.input, focused && styles.focused, style]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { fontFamily: fonts.bodyBlack, fontSize: 13, color: colors.ink },
  input: {
    backgroundColor: colors.white,
    borderRadius: radii.button,
    borderWidth: 2,
    borderColor: 'transparent',
    paddingHorizontal: 16,
    height: 52,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.ink,
    ...shadow.soft,
  },
  focused: { borderColor: colors.leaf },
});
