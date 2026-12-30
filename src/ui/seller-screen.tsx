import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors } from '@/theme/tokens';

import { IconButton } from './icon-button';
import { Heading } from './text';

/** Page frame of the seller screens: back button, title, scrolling content. */
export function SellerScreen({
  title,
  back = '/account',
  children,
}: {
  title: string;
  back?: '/account' | '/seller/products';
  children: React.ReactNode;
}) {
  const goBack = () => (router.canGoBack() ? router.back() : router.replace(back));
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.head}>
          <IconButton icon="back" label="Nazad" onPress={goBack} />
          <Heading size={30} style={styles.title}>
            {title}
          </Heading>
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  content: { padding: 20, gap: 14, paddingBottom: 48 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flexShrink: 1 },
});
