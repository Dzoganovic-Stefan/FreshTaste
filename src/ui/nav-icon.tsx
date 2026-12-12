import type { ColorValue } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

export type NavIconName =
  | 'home'
  | 'farms'
  | 'cart'
  | 'account'
  | 'search'
  | 'pin'
  | 'back'
  | 'clock'
  | 'chevron'
  | 'plus'
  | 'minus';

const paths: Record<NavIconName, React.ReactNode> = {
  plus: <Path d="M12 5v14M5 12h14" />,
  minus: <Path d="M5 12h14" />,
  back: <Path d="M15 5l-7 7 7 7" />,
  chevron: <Path d="M9 5l7 7-7 7" />,
  clock: (
    <>
      <Circle cx={12} cy={12} r={9} />
      <Path d="M12 7v5l3 2" />
    </>
  ),
  home: <Path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z" />,
  farms: <Path d="M3 10l9-6 9 6v11H3zM9 21v-6h6v6" />,
  cart: <Path d="M3 10h18l-2 10a1 1 0 01-1 1H6a1 1 0 01-1-1zM7 10l3-6M17 10l-3-6" />,
  account: (
    <>
      <Circle cx={12} cy={8} r={4} />
      <Path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7} />
      <Path d="M20 20l-4-4" />
    </>
  ),
  pin: (
    <>
      <Path d="M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12z" />
      <Circle cx={12} cy={9} r={2.5} />
    </>
  ),
};

/** Simple line icons for navigation and inputs (farm icons are for content). */
export function NavIcon({
  name,
  color,
  size = 24,
}: {
  name: NavIconName;
  color: ColorValue;
  size?: number;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </Svg>
  );
}
