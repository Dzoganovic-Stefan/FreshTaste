import { Tabs } from 'expo-router';

import { cartCount } from '@/state/cart-logic';
import { useStore } from '@/state/store';
import { colors, fonts } from '@/theme/tokens';
import { NavIcon, type NavIconName } from '@/ui/nav-icon';

const tabs: { name: string; title: string; icon: NavIconName }[] = [
  { name: 'index', title: 'Početna', icon: 'home' },
  { name: 'farms', title: 'Farme', icon: 'farms' },
  { name: 'cart', title: 'Korpa', icon: 'cart' },
  { name: 'account', title: 'Nalog', icon: 'account' },
];

export default function TabLayout() {
  const count = cartCount(useStore().cart);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.deepGreen,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.bodyBlack, fontSize: 11 },
        tabBarStyle: {
          backgroundColor: colors.white,
          borderTopWidth: 0,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          height: 84,
          paddingTop: 8,
          position: 'absolute',
          shadowColor: colors.ink,
          shadowOpacity: 0.08,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: -6 },
          elevation: 12,
        },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.name === 'cart' && count > 0 ? count : undefined,
            tabBarBadgeStyle: {
              backgroundColor: colors.bubblegum,
              color: colors.ink,
              fontFamily: fonts.bodyBlack,
            },
            tabBarIcon: ({ color }) => <NavIcon name={t.icon} color={color} />,
          }}
        />
      ))}
    </Tabs>
  );
}
