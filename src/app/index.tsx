import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, fonts, spacing } from '@/theme/tokens';

export default function HomeScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>FreshTaste</Text>
        <Text style={styles.subtitle}>Domaće sa farme, preuzmi u blizini.</Text>
        <Link href="/styleguide" style={styles.link}>
          Pogledaj stil
        </Link>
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
  title: { fontFamily: fonts.heading, fontSize: 38, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 16, color: colors.ink },
  link: { fontFamily: fonts.bodyBlack, fontSize: 14, color: colors.deepGreen, padding: spacing.sm },
});
