import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme/tokens';

// Sturdy farm icons from the mockup: solid earthy fills, 2px dark outline.
export type FarmIconName =
  | 'carrot'
  | 'apple'
  | 'milk'
  | 'egg'
  | 'honey'
  | 'bread'
  | 'wheat'
  | 'barn'
  | 'leaf'
  | 'basket'
  | 'tractor';

const line = {
  stroke: colors.iconOutline,
  strokeWidth: 2,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const;

const shapes: Record<FarmIconName, React.ReactNode> = {
  carrot: (
    <>
      <Path d="M14.5 9.5L4 20.5c-.6.6.1 1.3.7.8L16 11z" fill="#E8833A" {...line} />
      <Path
        d="M14 10l3-3M15 6c0-2 1-3 3-3 0 2-1 3-3 3zM18 9c2 0 3-1 3-3-2 0-3 1-3 3z"
        fill="#4E9A5B"
        {...line}
      />
      <Path d="M9 15l1.5 1.5M11.5 12.5L13 14" fill="none" {...line} />
    </>
  ),
  apple: (
    <>
      <Path
        d="M12 8c-2-1.6-8-1.6-8 4.6 0 4.6 3 8.4 5.6 8.4 1 0 1.4-.5 2.4-.5s1.4.5 2.4.5C17 21 20 17.2 20 12.6 20 6.4 14 6.4 12 8z"
        fill="#D64545"
        {...line}
      />
      <Path d="M12 8c0-2.2.8-3.6 2.4-4.4" fill="none" {...line} />
      <Path d="M13.5 5.5c1.6-1.8 4-1.6 4-1.6-.6 2-2.6 2.6-4 1.6z" fill="#4E9A5B" {...line} />
    </>
  ),
  milk: (
    <>
      <Path d="M8.5 2.5h7v3l2 3v12a1 1 0 01-1 1h-9a1 1 0 01-1-1v-12l2-3z" fill="#fff" {...line} />
      <Path d="M6.5 11h11v6h-11z" fill="#6BA4D6" {...line} />
    </>
  ),
  egg: (
    <>
      <Path
        d="M12 3c-4 0-7 6.5-7 10.5A7 7 0 0019 13.5C19 9.5 16 3 12 3z"
        fill="#F3E3C3"
        {...line}
      />
      <Path d="M9 14a3 3 0 003 3" fill="none" {...line} />
    </>
  ),
  honey: (
    <>
      <Rect x={5.5} y={8.5} width={13} height={12.5} rx={3} fill="#E0A526" {...line} />
      <Rect x={7} y={4} width={10} height={4.5} rx={1.2} fill="#8A5A2B" {...line} />
      <Path d="M9 14.5h6" fill="none" {...line} />
    </>
  ),
  bread: (
    <>
      <Path
        d="M3 13.5C3 9 7 6 12 6s9 3 9 7.5V18a1 1 0 01-1 1H4a1 1 0 01-1-1z"
        fill="#C98A4B"
        {...line}
      />
      <Path d="M8 10.5l1.5 2.5M12 9.5l1.5 2.5M16 10.5l1.5 2.5" fill="none" {...line} />
    </>
  ),
  wheat: (
    <>
      <Path d="M12 21V8" fill="none" {...line} />
      <Path
        d="M12 8c-2.5-.5-3.5-2.5-3.5-4.5 2.5.5 3.5 2.5 3.5 4.5zM12 8c2.5-.5 3.5-2.5 3.5-4.5-2.5.5-3.5 2.5-3.5 4.5zM12 13c-2.5-.5-3.5-2.5-3.5-4.5 2.5.5 3.5 2.5 3.5 4.5zM12 13c2.5-.5 3.5-2.5 3.5-4.5-2.5.5-3.5 2.5-3.5 4.5zM12 18c-2.5-.5-3.5-2.5-3.5-4.5 2.5.5 3.5 2.5 3.5 4.5zM12 18c2.5-.5 3.5-2.5 3.5-4.5-2.5.5-3.5 2.5-3.5 4.5z"
        fill="#D9A93A"
        {...line}
      />
    </>
  ),
  barn: (
    <>
      <Path d="M3 10l9-6 9 6v11H3z" fill="#B5443A" {...line} />
      <Path d="M9 21v-6h6v6M9 15l6 6M15 15l-6 6" fill="#fff" {...line} />
      <Path d="M10.5 10h3" fill="none" {...line} />
    </>
  ),
  leaf: (
    <>
      <Path d="M5 19C5 10 11 4 20 4c0 9-6 15-15 15z" fill="#4E9A5B" {...line} />
      <Path d="M5 19l8-8" fill="none" {...line} />
    </>
  ),
  basket: (
    <>
      <Path d="M3 10h18l-2 10a1 1 0 01-1 1H6a1 1 0 01-1-1z" fill="#C98A4B" {...line} />
      <Path d="M7 10l3-6M17 10l-3-6M9 14v3M12 14v3M15 14v3" fill="none" {...line} />
    </>
  ),
  tractor: (
    <>
      <Path d="M4 15V9h7l2 4h5a2 2 0 012 2v1" fill="#4E9A5B" {...line} />
      <Circle cx={7.5} cy={16.5} r={3.5} fill="#fff" {...line} />
      <Circle cx={18} cy={17.5} r={2.5} fill="#fff" {...line} />
      <Path d="M6 9V6h4v3" fill="none" {...line} />
    </>
  ),
};

export const farmIconNames = Object.keys(shapes) as FarmIconName[];

export function FarmIcon({ name, size = 30 }: { name: FarmIconName; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" testID={`farm-icon-${name}`}>
      {shapes[name]}
    </Svg>
  );
}
