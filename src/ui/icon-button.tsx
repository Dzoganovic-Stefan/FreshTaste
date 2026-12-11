import { colors, shadow } from '@/theme/tokens';

import { NavIcon, type NavIconName } from './nav-icon';
import { Squish } from './squish';

/** Round white 44px icon button from the mockup (.ibtn). */
export function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: NavIconName;
  label: string;
  onPress?: () => void;
}) {
  return (
    <Squish
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        borderRadius: 16,
        backgroundColor: colors.white,
        alignItems: 'center',
        justifyContent: 'center',
        ...shadow.soft,
      }}
    >
      <NavIcon name={icon} color={colors.ink} size={22} />
    </Squish>
  );
}
