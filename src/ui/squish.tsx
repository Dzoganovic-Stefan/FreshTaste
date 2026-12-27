import { useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

type Props = Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> };

/** Pressable that squishes to 95% on tap, like `:active{scale(.95)}` in the mockup. */
export function Squish({ style, children, onPressIn, onPressOut, ...rest }: Props) {
  const [scale] = useState(() => new Animated.Value(1));
  const to = (v: number) =>
    Animated.spring(scale, {
      toValue: v,
      speed: 40,
      bounciness: 12,
      useNativeDriver: true,
    }).start();
  // The style lives on the inner Animated.View, so sizing that matters to the parent
  // (flex, alignSelf) is mirrored on the Pressable that actually sits in the parent's layout.
  const flat = StyleSheet.flatten(style) ?? {};
  const outer = { flex: flat.flex, flexGrow: flat.flexGrow, alignSelf: flat.alignSelf };
  return (
    <Pressable
      {...rest}
      style={outer}
      onPressIn={(e) => {
        to(0.95);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        to(1);
        onPressOut?.(e);
      }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>
        {children as React.ReactNode}
      </Animated.View>
    </Pressable>
  );
}
