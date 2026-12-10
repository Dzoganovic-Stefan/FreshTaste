import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>FreshTaste</Text>
        <Text style={styles.subtitle}>Domaće sa farme, preuzmi u blizini.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.cream,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: { alignItems: 'center', gap: spacing.sm },
  title: { fontSize: 36, fontWeight: '800', color: colors.ink },
  subtitle: { fontSize: 16, color: colors.ink },
});
