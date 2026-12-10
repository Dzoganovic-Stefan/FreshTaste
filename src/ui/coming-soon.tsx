import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/theme/tokens';

import { FarmIcon, type FarmIconName } from './farm-icon';
import { Body, Heading } from './text';

/** Placeholder for tabs whose plan step hasn't been built yet. */
export function ComingSoon({
  title,
  icon,
  step,
}: {
  title: string;
  icon: FarmIconName;
  step: string;
}) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 24 }}
      >
        <FarmIcon name={icon} size={56} />
        <Heading size={30}>{title}</Heading>
        <Body muted>Uskoro ({step}).</Body>
      </View>
    </SafeAreaView>
  );
}
