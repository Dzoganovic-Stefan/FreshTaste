import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { farmCategories, nearbyFarms } from '@/data/catalog';
import { useCatalog } from '@/data/catalog-provider';
import { formatKm } from '@/lib/format';
import { useBuyerLocation } from '@/lib/use-buyer-location';
import { categories, colors, fonts, radii, shadow } from '@/theme/tokens';
import { FarmAvatar } from '@/ui/farm-avatar';
import { FarmIcon } from '@/ui/farm-icon';
import { NavIcon } from '@/ui/nav-icon';
import { Squish } from '@/ui/squish';
import { Body, Heading } from '@/ui/text';

export default function FarmsScreen() {
  const loc = useBuyerLocation();
  const { catalog } = useCatalog();
  const farms = useMemo(() => nearbyFarms(catalog, loc.coords), [catalog, loc.coords]);

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Heading size={30}>Farme u blizini</Heading>
        <Body muted>
          {farms.length} farmi, najbliže prvo · od: {loc.label}
        </Body>
        {farms.map((f) => (
          <Squish
            key={f.id}
            accessibilityRole="button"
            accessibilityLabel={`${f.name}, ${formatKm(f.distanceKm)}`}
            onPress={() => router.push({ pathname: '/farm/[id]', params: { id: f.id } })}
            style={styles.card}
          >
            <FarmAvatar name={f.name} logoUrl={f.logoUrl} size={60} />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {f.name}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {f.town} · {formatKm(f.distanceKm)}
              </Text>
              <View style={styles.cats}>
                {farmCategories(catalog, f.id).map((id) => {
                  const c = categories.find((x) => x.id === id)!;
                  return (
                    <View key={id} style={[styles.cat, { backgroundColor: c.tint }]}>
                      <FarmIcon name={c.icon} size={18} />
                    </View>
                  );
                })}
                <View style={styles.hours}>
                  <NavIcon name="clock" color={colors.muted} size={14} />
                  <Text style={styles.hoursText} numberOfLines={1}>
                    {f.pickupHours}
                  </Text>
                </View>
              </View>
            </View>
            <NavIcon name="chevron" color={colors.muted} size={20} />
          </Squish>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 12, paddingBottom: 120 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.card,
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  info: { flex: 1, gap: 2 },
  name: { fontFamily: fonts.bodyBlack, fontSize: 16, color: colors.ink },
  meta: { fontFamily: fonts.body, fontSize: 13, color: colors.muted },
  cats: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  cat: { width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hours: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  hoursText: { fontFamily: fonts.body, fontSize: 12, color: colors.muted, flexShrink: 1 },
});
