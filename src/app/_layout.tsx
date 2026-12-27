import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { CatalogProvider } from '@/data/catalog-provider';
import { AuthProvider } from '@/state/auth';
import { StoreProvider } from '@/state/store';
import { useAppFonts } from '@/theme/use-app-fonts';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const ready = useAppFonts();
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  return (
    <CatalogProvider>
      <AuthProvider>
        <StoreProvider persistCart>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </StoreProvider>
      </AuthProvider>
    </CatalogProvider>
  );
}
