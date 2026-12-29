import { Stack } from 'expo-router';

import { SellerProvider } from '@/state/seller';
import { SellerGate } from '@/ui/seller-gate';

/** Everything under /seller is for signed-in sellers only (SellerGate); buyers are sent back. */
export default function SellerLayout() {
  return (
    <SellerGate>
      <SellerProvider>
        <Stack screenOptions={{ headerShown: false }} />
      </SellerProvider>
    </SellerGate>
  );
}
