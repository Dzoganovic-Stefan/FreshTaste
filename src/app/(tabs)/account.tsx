import { router } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useStore } from '@/state/store';
import { colors } from '@/theme/tokens';
import { Button } from '@/ui/button';
import { FarmIcon } from '@/ui/farm-icon';
import { Body, Heading } from '@/ui/text';

export default function AccountScreen() {
  const { orders } = useStore();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 }}
      >
        <FarmIcon name="tractor" size={56} />
        <Heading size={30}>Nalog</Heading>
        <Body muted>Prijava i profil prodavca dolaze u koraku 4.</Body>
        <Button
          label={`Moje narudžbe (${orders.length})`}
          variant="light"
          onPress={() => router.push('/orders')}
        />
      </View>
    </SafeAreaView>
  );
}
