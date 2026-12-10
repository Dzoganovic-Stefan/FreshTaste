// Design tokens, copied from the mockup style guide (docs/mockups/StyleGuide.html, "New design").
export const colors = {
  leaf: '#2BD47D', // main actions, active
  deepGreen: '#0B7A45', // links, text accents
  ink: '#1B2B22', // text, dark buttons
  cream: '#FFF9EE', // background
  sunny: '#FFC93C', // prices, stars
  bubblegum: '#FF7AA2', // hearts, highlights
  sky: '#5BC0F8', // info
  grape: '#7B4FE0', // rewards (later)
  white: '#FFFFFF',
  muted: '#5E6B63', // secondary text
  body: '#3D4A42',
  mint: '#DDF7E8',
  photo: '#F3E9D6', // empty photo slot
  danger: '#E5484D',
  iconOutline: '#22301F',
} as const;

export const radii = { button: 16, tile: 22, card: 24, sheet: 30, pill: 999 } as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

export const fonts = {
  heading: 'Baloo2_800ExtraBold',
  headingBold: 'Baloo2_700Bold',
  body: 'Nunito_700Bold',
  bodySemi: 'Nunito_600SemiBold',
  bodyBlack: 'Nunito_900Black',
} as const;

export const shadow = {
  soft: {
    shadowColor: colors.ink,
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  sticker: {
    shadowColor: colors.ink,
    shadowOpacity: 0.18,
    shadowRadius: 0,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
} as const;

export type CategoryId = 'veggies' | 'fruit' | 'dairy' | 'eggs' | 'honey' | 'bakery';

export const categories: readonly {
  id: CategoryId;
  label: string;
  tint: string;
  icon: 'carrot' | 'apple' | 'milk' | 'egg' | 'honey' | 'bread';
}[] = [
  { id: 'veggies', label: 'Povrće', tint: '#FBE7D6', icon: 'carrot' },
  { id: 'fruit', label: 'Voće', tint: '#F9E0DE', icon: 'apple' },
  { id: 'dairy', label: 'Mliječni', tint: '#E3EEF8', icon: 'milk' },
  { id: 'eggs', label: 'Jaja', tint: '#F6EEDC', icon: 'egg' },
  { id: 'honey', label: 'Med', tint: '#FBF0D2', icon: 'honey' },
  { id: 'bakery', label: 'Pekara', tint: '#F3E4D2', icon: 'bread' },
];
